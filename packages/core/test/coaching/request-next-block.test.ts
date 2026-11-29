import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Match, Ref, Result, Schema } from "effect";
import * as SecureRandom from "effect/crypto/SecureRandom";

import { memoryPlanStoreLayer } from "../../src/coaching/memory-plan-store.js";
import { requestNextBlock } from "../../src/coaching/plan-blocks.js";
import type { PlanJob } from "../../src/coaching/plan-job.js";
import { identifyDraft } from "../../src/coaching/plan-machine.js";
import {
  BlockStatusSchema,
  PlanFailureReasonSchema,
} from "../../src/coaching/plan-record.js";
import {
  CurrentAthlete,
  PlanRuns,
  PlanStore,
  TrainingHistory,
} from "../../src/coaching/ports.js";
import type { PlanDraft, TrainingGoal } from "../../src/coaching/training.js";
import { AthleteIdSchema } from "../../src/coaching/training.js";

const athleteId = Schema.decodeSync(AthleteIdSchema);

const owner = athleteId("a");

const goal: TrainingGoal = {
  daysPerWeek: 3,
  notes: "",
  sports: ["run"],
  startsOn: "2027-01-04",
  title: "Spring 10K",
  weeks: 8,
};

const week = (number: number) => ({ focus: "", sessions: [], week: number });

const firstDraft: PlanDraft = {
  phases: [
    {
      focus: "Base",
      fromWeek: 1,
      name: "Base",
      toWeek: 8,
      weeklyMinutes: { high: 200, low: 60 },
    },
  ],
  rationale: "Generated.",
  weeks: [1, 2, 3, 4].map(week),
};

const checkIn = { summary: "Block one felt easy; no missed sessions." };

const ScenarioSchema = Schema.Struct({
  caller: Schema.Literals(["owner", "other athlete"]),
  connected: Schema.Boolean,
  lastBlock: Schema.Literals(["none", "Pending", "Failed", "all detailed"]),
  role: Schema.Literals(["draft", "active"]),
  status: Schema.Literals(["Pending", "Ready", "Failed"]),
});

type Scenario = typeof ScenarioSchema.Type;

const expected = (scenario: Scenario) => {
  if (scenario.caller !== "owner") {
    return "UnknownPlan";
  }

  if (scenario.status !== "Ready") {
    return "PlanNotReady";
  }

  if (scenario.role !== "active") {
    return "PlanNotActive";
  }

  if (scenario.lastBlock === "Pending") {
    return "unchanged";
  }

  if (scenario.lastBlock === "all detailed") {
    return "NoBlockLeft";
  }

  return scenario.connected ? "started" : "SuuntoNotConnected";
};

const arrange = Effect.fn("arrange")(function* arrange(scenario: Scenario) {
  const store = yield* PlanStore;
  const record = yield* store.create(owner, goal);

  yield* Match.value(scenario.status).pipe(
    Match.when("Pending", () => Effect.void),
    Match.when("Failed", () =>
      store.fail(
        record.id,
        PlanFailureReasonSchema.cases.CoachUnavailable.make({})
      )
    ),
    Match.when("Ready", () =>
      identifyDraft(firstDraft).pipe(
        Effect.flatMap((draft) => store.complete(record.id, draft))
      )
    ),
    Match.exhaustive
  );

  if (scenario.role === "active") {
    yield* store.activate(owner, record.id);
  }

  if (scenario.lastBlock !== "none") {
    yield* store.addBlock(owner, record.id, {
      block: 2,
      checkIn,
      phase: "Base",
    });
  }

  yield* Match.value(scenario.lastBlock).pipe(
    Match.when("Failed", () =>
      store.failBlock(
        record.id,
        2,
        PlanFailureReasonSchema.cases.CoachUnavailable.make({})
      )
    ),
    Match.when("all detailed", () =>
      store.completeBlock(record.id, 2, [5, 6, 7, 8].map(week))
    ),
    Match.orElse(() => Effect.void)
  );

  const stored = yield* store.read(owner, record.id);

  if (stored === undefined) {
    return yield* Effect.die("arrange always stores the plan");
  }

  return stored;
});

describe("requesting the next block", () => {
  it.effect.prop(
    "starts one block run only for the owner's active ready plan with weeks left and Suunto connected",
    { scenario: ScenarioSchema },
    ({ scenario }) =>
      Effect.gen(function* checkRequest() {
        const jobs = yield* Ref.make<readonly PlanJob[]>([]);

        const layer = Layer.mergeAll(
          memoryPlanStoreLayer.pipe(
            Layer.provideMerge(SecureRandom.layerWebCrypto)
          ),
          Layer.succeed(
            PlanRuns,
            PlanRuns.of({
              start: (job) => Ref.update(jobs, (all) => [...all, job]),
            })
          ),
          Layer.succeed(
            TrainingHistory,
            TrainingHistory.of({
              connected: () => Effect.succeed(scenario.connected),
              recent: (_, window) =>
                Effect.succeed({ ...window, workouts: [] }),
            })
          )
        );

        yield* Effect.gen(function* run() {
          const before = yield* arrange(scenario);

          const result = yield* requestNextBlock
            .handler({ checkIn, planId: before.id })
            .pipe(
              Effect.provideService(
                CurrentAthlete,
                scenario.caller === "owner" ? owner : athleteId("b")
              ),
              Effect.result
            );

          const after = yield* (yield* PlanStore).read(owner, before.id);
          const started = yield* Ref.get(jobs);
          const outcome = expected(scenario);

          if (outcome === "started") {
            const block = after?.blocks.find((stored) => stored.block === 2);

            expect(Result.isSuccess(result)).toBe(true);
            expect(started.map((job) => job._tag)).toStrictEqual(["NextBlock"]);
            expect(
              block !== undefined &&
                BlockStatusSchema.guards.Pending(block.status)
            ).toBe(true);
            expect(block?.checkIn).toStrictEqual(checkIn);
            expect(Result.getOrUndefined(result)).toStrictEqual(after);
          } else {
            expect(started).toStrictEqual([]);
            expect(after).toStrictEqual(before);
            expect(
              Result.match(result, {
                onFailure: (failure) => failure._tag,
                onSuccess: () => "unchanged",
              })
            ).toBe(outcome);
          }
        }).pipe(Effect.provide(layer));
      }),
    { arbitrary: { runs: 200 } }
  );
});
