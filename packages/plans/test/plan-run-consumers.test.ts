import { describe, expect, it } from "@effect/vitest";
import {
  Coach,
  CoachingConfig,
  memoryPlanStoreLayer,
  PlanStore,
  TrainingHistory,
} from "@rat-stack/core";
import type { PlanStoreUnavailable } from "@rat-stack/core";
import type { IdentifiedDraft } from "@rat-stack/core/contracts";
import { PlanFailureReasonSchema } from "@rat-stack/core/contracts";
import { Effect, Layer, Ref, Schema } from "effect";
import * as SecureRandom from "effect/crypto/SecureRandom";

import { failDeadPlan, runQueuedPlan } from "../src/plan-run-consumers.js";
import { PlanRunMessageSchema } from "../src/plan-run-message.js";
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
  kind: Schema.Literals(["FirstDraft", "NextBlock"]),
  queue: Schema.Literals(["runs", "dead"]),
  sender: Schema.Literals(["owner", "other athlete"]),
  status: Schema.Literals(["Pending", "Ready", "Failed"]),
});

type Scenario = typeof ScenarioSchema.Type;

interface Expected {
  readonly calls: number;
  readonly status: string;
}

const expected = (scenario: Scenario): Expected => {
  if (scenario.status !== "Pending" || scenario.sender !== "owner") {
    return { calls: 0, status: scenario.status };
  }

  return scenario.queue === "runs"
    ? { calls: 1, status: "Ready" }
    : { calls: 0, status: "Failed" };
};

const checkIn = { summary: "The block felt easy; no sessions missed." };

const quietBlock = [5, 6, 7, 8].map((week) => ({
  focus: "Rest",
  sessions: [],
  week,
}));

const consumerLayer = (calls: Ref.Ref<number>) =>
  Layer.mergeAll(
    memoryPlanStoreLayer.pipe(Layer.provideMerge(SecureRandom.layerWebCrypto)),
    Layer.succeed(
      Coach,
      Coach.of({
        detailBlock: () =>
          Ref.update(calls, (n) => n + 1).pipe(Effect.as(quietBlock)),
        draft: () =>
          Ref.update(calls, (n) => n + 1).pipe(Effect.as(quietDraft)),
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

const settle = {
  Failed: (block: Settler) => block.fail,
  Pending: () => Effect.void,
  Ready: (block: Settler) => block.complete,
} as const;

interface Settler {
  readonly complete: Effect.Effect<void, PlanStoreUnavailable>;
  readonly fail: Effect.Effect<void, PlanStoreUnavailable>;
}

const historyUnavailable =
  PlanFailureReasonSchema.cases.TrainingHistoryUnavailable.make({});

const arrangeFirstDraft = (scenario: Scenario) =>
  Effect.gen(function* firstDraft() {
    const store = yield* PlanStore;
    const record = yield* store.create(athleteId("a"), halfMarathon);

    yield* settle[scenario.status]({
      complete: store.complete(record.id, quietDraft),
      fail: store.fail(record.id, historyUnavailable),
    });

    return {
      message: PlanRunMessageSchema.cases.FirstDraft.make({
        athlete: athleteId(scenario.sender === "owner" ? "a" : "b"),
        planId: record.id,
      }),
      observe: store
        .read(athleteId("a"), record.id)
        .pipe(Effect.map((settled) => settled?.status._tag)),
    };
  });

const arrangeNextBlock = (scenario: Scenario) =>
  Effect.gen(function* nextBlock() {
    const store = yield* PlanStore;
    const owner = athleteId("a");
    const record = yield* store.create(owner, halfMarathon);

    yield* store.complete(record.id, quietDraft);
    yield* store.activate(owner, record.id);
    yield* store.addBlock(owner, record.id, {
      block: 2,
      checkIn,
      phase: "Base",
    });
    yield* settle[scenario.status]({
      complete: store.completeBlock(record.id, 2, []),
      fail: store.failBlock(record.id, 2, historyUnavailable),
    });

    return {
      message: PlanRunMessageSchema.cases.NextBlock.make({
        athlete: athleteId(scenario.sender === "owner" ? "a" : "b"),
        block: 2,
        planId: record.id,
      }),
      observe: store.read(owner, record.id).pipe(
        Effect.tap((settled) =>
          Effect.sync(() => {
            expect(settled?.status._tag).toBe("Ready");
          })
        ),
        Effect.map(
          (settled) =>
            settled?.blocks.find((block) => block.block === 2)?.status._tag
        )
      ),
    };
  });

describe("plan run consumers", () => {
  it.effect.prop(
    "run only a pending plan or block its owner queued, and fail only a pending one when its runs die; a block never changes the plan's status",
    { scenario: ScenarioSchema },
    ({ scenario }) =>
      Effect.gen(function* consumeOne() {
        const calls = yield* Ref.make(0);

        yield* Effect.gen(function* withStore() {
          const { message, observe } = yield* scenario.kind === "FirstDraft"
            ? arrangeFirstDraft(scenario)
            : arrangeNextBlock(scenario);

          yield* scenario.queue === "runs"
            ? runQueuedPlan(message)
            : failDeadPlan(message);

          expect({
            calls: yield* Ref.get(calls),
            status: yield* observe,
          }).toStrictEqual(expected(scenario));
        }).pipe(Effect.provide(consumerLayer(calls)));
      })
  );
});
