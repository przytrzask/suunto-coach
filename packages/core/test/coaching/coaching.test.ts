import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Ref, Schema } from "effect";
import * as SecureRandom from "effect/crypto/SecureRandom";

import {
  listPlans,
  readPlan,
  requestPlan,
  suuntoStatus,
} from "../../src/coaching/coaching.js";
import { memoryPlanStoreLayer } from "../../src/coaching/memory-plan-store.js";
import type { PlanRecord } from "../../src/coaching/plan-record.js";
import { PlanStatusSchema } from "../../src/coaching/plan-record.js";
import {
  CurrentAthlete,
  PlanRuns,
  TrainingHistory,
} from "../../src/coaching/ports.js";
import type { TrainingGoal } from "../../src/coaching/training.js";
import { AthleteIdSchema } from "../../src/coaching/training.js";

const athlete = Schema.decodeSync(AthleteIdSchema);

const goal: TrainingGoal = {
  daysPerWeek: 4,
  notes: "Knee niggle last spring",
  sports: ["run"],
  startsOn: "2026-11-09",
  title: "Half marathon",
  weeks: 10,
};

const historyFor = (connected: boolean) =>
  Layer.succeed(
    TrainingHistory,
    TrainingHistory.of({
      connected: () => Effect.succeed(connected),
      recent: (_athlete, window) =>
        Effect.succeed({ from: window.from, to: window.to, workouts: [] }),
    })
  );

const harness = Effect.fn("harness")(function* harness(connected: boolean) {
  const started = yield* Ref.make<readonly PlanRecord[]>([]);

  const runs = Layer.succeed(
    PlanRuns,
    PlanRuns.of({
      start: (record) => Ref.update(started, (all) => [...all, record]),
    })
  );

  return {
    layer: Layer.mergeAll(
      memoryPlanStoreLayer.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
      historyFor(connected),
      runs
    ),
    started,
  };
});

describe("coaching capabilities", () => {
  it.effect("refuses a plan request until Suunto is connected", () =>
    Effect.gen(function* refusesWithoutSuunto() {
      const { layer, started } = yield* harness(false);

      const program = Effect.gen(function* attempt() {
        const error = yield* requestPlan.handler(goal).pipe(Effect.flip);
        const plans = yield* listPlans.handler({});
        const status = yield* suuntoStatus.handler({});

        return { error, plans, status };
      }).pipe(
        Effect.provideService(CurrentAthlete, athlete("a")),
        Effect.provide(layer)
      );

      const { error, plans, status } = yield* program;

      expect(error._tag).toBe("SuuntoNotConnected");
      expect(plans).toStrictEqual([]);
      expect(status).toStrictEqual({ connected: false });
      expect(yield* Ref.get(started)).toStrictEqual([]);
    })
  );

  it.effect("stores a pending plan and starts exactly one run for it", () =>
    Effect.gen(function* startsOneRun() {
      const { layer, started } = yield* harness(true);

      const { plans, record, reread } = yield* Effect.gen(function* request() {
        const created = yield* requestPlan.handler(goal);

        return {
          plans: yield* listPlans.handler({}),
          record: created,
          reread: yield* readPlan.handler({ planId: created.id }),
        };
      }).pipe(
        Effect.provideService(CurrentAthlete, athlete("a")),
        Effect.provide(layer)
      );

      expect(record.status).toStrictEqual(
        PlanStatusSchema.cases.Pending.make({})
      );
      expect(record.goal).toStrictEqual(goal);
      expect(reread).toStrictEqual(record);
      expect(plans).toStrictEqual([record]);
      expect(yield* Ref.get(started)).toStrictEqual([record]);
    })
  );

  it.effect("hides one athlete's plans from another", () =>
    Effect.gen(function* isolatesAthletes() {
      const { layer } = yield* harness(true);

      const { error, others } = yield* Effect.gen(function* crossRead() {
        const created = yield* requestPlan
          .handler(goal)
          .pipe(Effect.provideService(CurrentAthlete, athlete("a")));

        return yield* Effect.gen(function* asOther() {
          return {
            error: yield* readPlan
              .handler({ planId: created.id })
              .pipe(Effect.flip),
            others: yield* listPlans.handler({}),
          };
        }).pipe(Effect.provideService(CurrentAthlete, athlete("b")));
      }).pipe(Effect.provide(layer));

      expect(error._tag).toBe("UnknownPlan");
      expect(others).toStrictEqual([]);
    })
  );
});
