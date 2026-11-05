import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Match, Predicate, Ref, Schema } from "effect";
import * as SecureRandom from "effect/crypto/SecureRandom";

import {
  CoachUnavailable,
  SuuntoNotConnected,
  TrainingHistoryUnavailable,
} from "../../src/coaching/errors.js";
import { memoryPlanStoreLayer } from "../../src/coaching/memory-plan-store.js";
import {
  planOutcome,
  runPlanMachine,
} from "../../src/coaching/plan-machine.js";
import { PlanStatusSchema } from "../../src/coaching/plan-record.js";
import type { PlanFailureReason } from "../../src/coaching/plan-record.js";
import type { PlanViolation } from "../../src/coaching/plan-rules.js";
import { Coach, PlanStore, TrainingHistory } from "../../src/coaching/ports.js";
import type { AthleteId, PlanDraft } from "../../src/coaching/training.js";
import { AthleteIdSchema } from "../../src/coaching/training.js";
import {
  GeneratedGoal,
  GeneratedLoads,
  GeneratedPolicy,
  conservativeDraft,
  goalFrom,
  policyFrom,
} from "./fixtures.js";

const HistoryBehaviour = Schema.Literals([
  "ok",
  "not-connected",
  "unavailable",
]);

const Attempt = Schema.Literals(["valid", "invalid", "fails"]);

const ScenarioSchema = Schema.Struct({
  attempts: Schema.Array(Attempt).check(Schema.isMaxLength(6)),
  generatedGoal: GeneratedGoal,
  generatedPolicy: GeneratedPolicy,
  history: HistoryBehaviour,
  loads: GeneratedLoads,
  maxAttempts: Schema.Int.check(Schema.isBetween({ maximum: 4, minimum: 1 })),
});

type Scenario = typeof ScenarioSchema.Type;

interface Expected {
  readonly calls: number;
  readonly outcome: "Ready" | PlanFailureReason["_tag"];
}

const model = (scenario: Scenario): Expected => {
  if (scenario.history === "not-connected") {
    return { calls: 0, outcome: "SuuntoNotConnected" };
  }

  if (scenario.history === "unavailable") {
    return { calls: 0, outcome: "TrainingHistoryUnavailable" };
  }

  for (let index = 0; index < scenario.maxAttempts; index += 1) {
    const attempt = scenario.attempts[index] ?? "valid";

    if (attempt === "fails") {
      return { calls: index + 1, outcome: "CoachUnavailable" };
    }

    if (attempt === "valid") {
      return { calls: index + 1, outcome: "Ready" };
    }
  }

  return { calls: scenario.maxAttempts, outcome: "PlanRejected" };
};

const athlete: AthleteId = Schema.decodeSync(AthleteIdSchema)("athlete-1");

const run = Effect.fn("runScenario")(function* runScenario(scenario: Scenario) {
  const goal = goalFrom(scenario.generatedGoal);
  const policy = policyFrom(scenario.generatedPolicy);

  const valid = conservativeDraft(
    goal,
    policy.baselineFloorMinutes,
    policy,
    scenario.loads
  );

  const invalid: PlanDraft = {
    ...valid,
    weeks: [...valid.weeks, ...valid.weeks],
  };

  const calls = yield* Ref.make<readonly (readonly PlanViolation[])[]>([]);

  const coach = Coach.of({
    draft: (request) =>
      Ref.modify(calls, (seen) => [
        seen.length,
        [...seen, request.rejected],
      ]).pipe(
        Effect.flatMap((index) =>
          Match.value(scenario.attempts[index] ?? "valid").pipe(
            Match.when("valid", () => Effect.succeed(valid)),
            Match.when("invalid", () => Effect.succeed(invalid)),
            Match.when("fails", () =>
              Effect.fail(
                new CoachUnavailable({ cause: "planned", phase: "status" })
              )
            ),
            Match.exhaustive
          )
        )
      ),
  });

  const history = TrainingHistory.of({
    connected: () => Effect.succeed(scenario.history !== "not-connected"),
    recent: (_athlete, window) =>
      Match.value(scenario.history).pipe(
        Match.when("ok", () =>
          Effect.succeed({ from: window.from, to: window.to, workouts: [] })
        ),
        Match.when("not-connected", () =>
          Effect.fail(new SuuntoNotConnected())
        ),
        Match.when("unavailable", () =>
          Effect.fail(
            new TrainingHistoryUnavailable({ cause: "planned", phase: "call" })
          )
        ),
        Match.exhaustive
      ),
  });

  const store = yield* PlanStore;
  const record = yield* store.create(athlete, goal);

  const outcome = yield* runPlanMachine({
    maxAttempts: scenario.maxAttempts,
    policy,
    record,
  }).pipe(
    Effect.provideService(Coach, coach),
    Effect.provideService(TrainingHistory, history)
  );

  const stored = yield* store.read(athlete, record.id);

  return { calls: yield* Ref.get(calls), outcome, stored, valid };
});

const layer = memoryPlanStoreLayer.pipe(
  Layer.provide(SecureRandom.layerWebCrypto)
);

describe("plan lifecycle", () => {
  it.effect.prop(
    "matches the reference model for generated histories and coach behaviour",
    { scenario: ScenarioSchema },
    ({ scenario }) =>
      Effect.gen(function* matchesModel() {
        const expected = model(scenario);
        const { calls, outcome, stored, valid } = yield* run(scenario);

        expect(calls).toHaveLength(expected.calls);
        expect(calls[0] ?? []).toStrictEqual([]);

        for (const rejected of calls.slice(1)) {
          expect(rejected.length).toBeGreaterThan(0);
        }

        const status = stored?.status;

        if (expected.outcome === "Ready") {
          expect(outcome).toStrictEqual(planOutcome.Ready({ draft: valid }));
          expect(status).toStrictEqual(
            PlanStatusSchema.cases.Ready.make({ draft: valid })
          );
        } else {
          expect(Predicate.isTagged(outcome, "Failed")).toBe(true);
          expect(
            status !== undefined && PlanStatusSchema.guards.Failed(status)
              ? status.reason._tag
              : undefined
          ).toBe(expected.outcome);
          expect(
            Predicate.isTagged(outcome, "Failed") ? outcome.reason : undefined
          ).toStrictEqual(
            status !== undefined && PlanStatusSchema.guards.Failed(status)
              ? status.reason
              : undefined
          );
        }
      }).pipe(Effect.provide(layer)),
    { arbitrary: { runs: 200 } }
  );
});
