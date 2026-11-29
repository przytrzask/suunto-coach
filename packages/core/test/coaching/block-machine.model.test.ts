import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Match, Option, Predicate, Ref, Schema } from "effect";
import * as SecureRandom from "effect/crypto/SecureRandom";

import { runBlockMachine } from "../../src/coaching/block-machine.js";
import type { BlockRequest } from "../../src/coaching/coach.js";
import {
  CoachUnavailable,
  SuuntoNotConnected,
  TrainingHistoryUnavailable,
} from "../../src/coaching/errors.js";
import { memoryPlanStoreLayer } from "../../src/coaching/memory-plan-store.js";
import { identifyDraft } from "../../src/coaching/plan-machine.js";
import type { PlanFailureReason } from "../../src/coaching/plan-record.js";
import { BlockStatusSchema } from "../../src/coaching/plan-record.js";
import { pendingBlock } from "../../src/coaching/plan-run.js";
import { Coach, PlanStore, TrainingHistory } from "../../src/coaching/ports.js";
import type {
  DraftWeek,
  PlanDraft,
  TrainingGoal,
} from "../../src/coaching/training.js";
import { AthleteIdSchema } from "../../src/coaching/training.js";
import { GeneratedPolicy, easySteps, policyFrom } from "./fixtures.js";

const HistoryBehaviour = Schema.Literals([
  "ok",
  "not-connected",
  "unavailable",
]);

const Attempt = Schema.Literals(["valid", "invalid", "fails"]);

const ScenarioSchema = Schema.Struct({
  attempts: Schema.Array(Attempt).check(Schema.isMaxLength(6)),
  baseWeeks: Schema.Int.check(Schema.isBetween({ maximum: 12, minimum: 5 })),
  generatedPolicy: GeneratedPolicy,
  goalWeeks: Schema.Int.check(Schema.isBetween({ maximum: 20, minimum: 5 })),
  history: HistoryBehaviour,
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

const athlete = Schema.decodeSync(AthleteIdSchema)("athlete-1");

const checkIn = { summary: "Felt strong. Missed one long run for work." };

const quietWeek = (week: number): DraftWeek => ({
  focus: "Easy",
  sessions: [
    {
      day: 2,
      description: "Easy",
      durationMinutes: 20,
      kind: "easy",
      sport: "run",
      steps: easySteps(20),
      title: "Easy run",
    },
  ],
  week,
});

const weeksBetween = (fromWeek: number, toWeek: number) =>
  Array.from({ length: toWeek - fromWeek + 1 }, (_, index) =>
    quietWeek(fromWeek + index)
  );

const setUp = Effect.fn("setUp")(function* setUp(scenario: Scenario) {
  const goalWeeks = Math.max(scenario.goalWeeks, scenario.baseWeeks + 1);

  const goal: TrainingGoal = {
    daysPerWeek: 3,
    notes: "",
    sports: ["run"],
    startsOn: "2027-01-04",
    title: "Generated goal",
    weeks: goalWeeks,
  };

  const firstDraft: PlanDraft = {
    phases: [
      {
        focus: "Base",
        fromWeek: 1,
        name: "Base",
        toWeek: scenario.baseWeeks,
        weeklyMinutes: { high: 200, low: 60 },
      },
      {
        focus: "Build",
        fromWeek: scenario.baseWeeks + 1,
        name: "Build",
        toWeek: goalWeeks,
        weeklyMinutes: { high: 200, low: 60 },
      },
    ],
    rationale: "Generated.",
    weeks: weeksBetween(1, 4),
  };

  const store = yield* PlanStore;
  const created = yield* store.create(athlete, goal);

  yield* store.complete(created.id, yield* identifyDraft(firstDraft));
  yield* store.activate(athlete, created.id);
  yield* store.addBlock(athlete, created.id, {
    block: 2,
    checkIn,
    phase: "Base",
  });

  const record = yield* store.read(athlete, created.id);

  return record;
});

const run = Effect.fn("runScenario")(function* runScenario(scenario: Scenario) {
  const record = yield* setUp(scenario);

  const pending =
    record === undefined ? Option.none() : pendingBlock(record, 2);

  if (record === undefined || Option.isNone(pending)) {
    return yield* Effect.die("the scenario always leaves block 2 pending");
  }

  const { range } = pending.value;
  const valid = weeksBetween(range.fromWeek, range.toWeek);
  const invalid = [...valid, quietWeek(range.toWeek + 1)];
  const requests = yield* Ref.make<readonly BlockRequest[]>([]);

  const coach = Coach.of({
    detailBlock: (request) =>
      Ref.modify(requests, (seen) => [seen.length, [...seen, request]]).pipe(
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
    draft: () => Effect.die("the block machine never drafts a whole plan"),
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

  const outcome = yield* runBlockMachine({
    block: range,
    checkIn: pending.value.checkIn,
    maxAttempts: scenario.maxAttempts,
    policy: policyFrom(scenario.generatedPolicy),
    record,
    today: "2027-01-25",
  }).pipe(
    Effect.provideService(Coach, coach),
    Effect.provideService(TrainingHistory, history)
  );

  const stored = yield* (yield* PlanStore).read(athlete, record.id);

  return {
    before: record,
    outcome,
    range,
    requests: yield* Ref.get(requests),
    stored,
    valid,
  };
});

const layer = memoryPlanStoreLayer.pipe(
  Layer.provideMerge(SecureRandom.layerWebCrypto)
);

describe("block lifecycle", () => {
  it.effect.prop(
    "matches the reference model, and a block never changes the plan's own status",
    { scenario: ScenarioSchema },
    ({ scenario }) =>
      Effect.gen(function* matchesModel() {
        const expected = model(scenario);

        const { before, outcome, range, requests, stored, valid } =
          yield* run(scenario);

        const block = stored?.blocks.find((candidate) => candidate.block === 2);

        expect(requests).toHaveLength(expected.calls);
        expect(stored?.status).toStrictEqual(before.status);
        expect(stored?.blocks[0]).toStrictEqual(before.blocks[0]);
        expect(range.toWeek - range.fromWeek).toBeLessThan(4);
        expect(range.fromWeek).toBe(5);

        for (const [index, request] of requests.entries()) {
          expect(request.checkIn).toStrictEqual(checkIn);
          expect(request.block).toStrictEqual(range);
          expect(request.previousWeeks).toStrictEqual(before.blocks[0]?.weeks);
          expect(request.rejected.length > 0).toBe(index > 0);
        }

        if (expected.outcome === "Ready") {
          const weeks = block?.weeks ?? [];
          const sessions = weeks.flatMap((week) => week.sessions);

          expect(Predicate.isTagged(outcome, "Ready")).toBe(true);
          expect(
            block !== undefined && BlockStatusSchema.guards.Ready(block.status)
          ).toBe(true);
          expect(
            weeks.map((week) => ({
              ...week,
              sessions: week.sessions.map(({ id: _id, ...session }) => session),
            }))
          ).toStrictEqual(valid);
          expect(new Set(sessions.map((session) => session.id)).size).toBe(
            sessions.length
          );
        } else {
          expect(block?.weeks).toStrictEqual([]);
          expect(
            block !== undefined && BlockStatusSchema.guards.Failed(block.status)
              ? block.status.reason._tag
              : undefined
          ).toBe(expected.outcome);
        }
      }).pipe(Effect.provide(layer)),
    { arbitrary: { runs: 200 } }
  );
});
