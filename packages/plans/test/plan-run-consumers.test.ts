import { describe, expect, it } from "@effect/vitest";
import {
  Coach,
  CoachingConfig,
  memoryPlanStoreLayer,
  PlanStore,
  TrainingHistory,
} from "@rat-stack/core";
import type { IdentifiedDraft, PlanRecord } from "@rat-stack/core/contracts";
import { PlanFailureReasonSchema } from "@rat-stack/core/contracts";
import { Effect, Layer, Ref, Schema } from "effect";
import * as SecureRandom from "effect/crypto/SecureRandom";

import { failDeadPlan, runQueuedPlan } from "../src/plan-run-consumers.js";
import { athleteId, halfMarathon } from "./fixtures.js";

const quietDraft: IdentifiedDraft = {
  phases: [
    {
      focus: "Easy volume",
      fromWeek: 1,
      name: "Base",
      toWeek: halfMarathon.weeks,
      weeklyMinutes: { high: 0, low: 0 },
    },
  ],
  rationale: "Rest first.",
  weeks: [1, 2, 3, 4].map((week) => ({ focus: "Rest", sessions: [], week })),
};

const ScenarioSchema = Schema.Struct({
  queue: Schema.Literals(["runs", "dead"]),
  sender: Schema.Literals(["owner", "other athlete"]),
  status: Schema.Literals(["Pending", "Ready", "Failed"]),
});

type Scenario = typeof ScenarioSchema.Type;

interface Expected {
  readonly drafts: number;
  readonly status: PlanRecord["status"]["_tag"];
}

const expected = (scenario: Scenario): Expected => {
  if (scenario.status !== "Pending" || scenario.sender !== "owner") {
    return { drafts: 0, status: scenario.status };
  }

  return scenario.queue === "runs"
    ? { drafts: 1, status: "Ready" }
    : { drafts: 0, status: "Failed" };
};

const consumerLayer = (drafts: Ref.Ref<number>) =>
  Layer.mergeAll(
    memoryPlanStoreLayer.pipe(Layer.provideMerge(SecureRandom.layerWebCrypto)),
    Layer.succeed(
      Coach,
      Coach.of({
        draft: () =>
          Ref.update(drafts, (n) => n + 1).pipe(Effect.as(quietDraft)),
      })
    ),
    Layer.succeed(
      TrainingHistory,
      TrainingHistory.of({
        connected: () => Effect.succeed(true),
        recent: (_, window) => Effect.succeed({ ...window, workouts: [] }),
      })
    ),
    CoachingConfig.configLayer({
      baselineFloorMinutes: 90,
      baselineWeeks: 4,
      heartRateMax: 1,
      heartRateMin: 0.5,
      maxAttempts: 1,
      powerMax: 1.5,
      powerMin: 0.4,
      rampRatio: 0.1,
      speedMax: 1.3,
      speedMin: 0.5,
    })
  );

describe("plan run consumers", () => {
  it.effect.prop(
    "draft only a pending plan its owner queued, and fail only a pending plan when its runs die",
    { scenario: ScenarioSchema },
    ({ scenario }) =>
      Effect.gen(function* consumeOne() {
        const drafts = yield* Ref.make(0);

        yield* Effect.gen(function* withStore() {
          const store = yield* PlanStore;
          const owner = athleteId("a");
          const record = yield* store.create(owner, halfMarathon);

          if (scenario.status === "Ready") {
            yield* store.complete(record.id, quietDraft);
          }

          if (scenario.status === "Failed") {
            yield* store.fail(
              record.id,
              PlanFailureReasonSchema.cases.TrainingHistoryUnavailable.make({})
            );
          }

          const message = {
            athlete: athleteId(scenario.sender === "owner" ? "a" : "b"),
            planId: record.id,
          };

          yield* scenario.queue === "runs"
            ? runQueuedPlan(message)
            : failDeadPlan(message);

          const settled = yield* store.read(owner, record.id);

          expect({
            drafts: yield* Ref.get(drafts),
            status: settled?.status._tag,
          }).toStrictEqual(expected(scenario));
        }).pipe(Effect.provide(consumerLayer(drafts)));
      })
  );
});
