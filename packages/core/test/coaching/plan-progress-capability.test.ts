import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Ref, Result, Schema } from "effect";
import * as SecureRandom from "effect/crypto/SecureRandom";
import { TestClock } from "effect/testing";

import { SuuntoNotConnected } from "../../src/coaching/errors.js";
import { memoryPlanStoreLayer } from "../../src/coaching/memory-plan-store.js";
import { identifyDraft } from "../../src/coaching/plan-machine.js";
import { planProgress } from "../../src/coaching/plan-progress.js";
import {
  CurrentAthlete,
  PlanStore,
  TrainingHistory,
} from "../../src/coaching/ports.js";
import type { AthleteId, PlanDraft } from "../../src/coaching/training.js";
import { AthleteIdSchema } from "../../src/coaching/training.js";
import { easySteps } from "./fixtures.js";

const athleteId = Schema.decodeSync(AthleteIdSchema);

const owner = athleteId("a");

const run = (day: number) => ({
  day,
  description: "",
  durationMinutes: 30,
  kind: "easy" as const,
  sport: "run" as const,
  steps: easySteps(30),
  title: "Easy run",
});

const draft: PlanDraft = {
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
  weeks: [1, 2, 3, 4].map((week) => ({
    focus: "",
    sessions: [run(2), run(4)],
    week,
  })),
};

const ScenarioSchema = Schema.Struct({
  caller: Schema.Literals(["owner", "other athlete"]),
  connected: Schema.Boolean,
  role: Schema.Literals(["draft", "active"]),
});

type Scenario = typeof ScenarioSchema.Type;

const expected = (scenario: Scenario) => {
  if (scenario.caller !== "owner") {
    return "UnknownPlan";
  }

  if (scenario.role !== "active") {
    return "PlanNotActive";
  }

  return scenario.connected ? "progress" : "SuuntoNotConnected";
};

describe("plan progress capability", () => {
  it.effect.prop(
    "answers only for the owner's active plan, from the owner's Suunto workouts since the plan's first session",
    { scenario: ScenarioSchema },
    ({ scenario }) =>
      Effect.gen(function* checkProgress() {
        const asked = yield* Ref.make<
          readonly {
            readonly athlete: AthleteId;
            readonly from: string;
            readonly to: string;
          }[]
        >([]);

        yield* TestClock.setTime(
          DateTime.toEpochMillis(DateTime.makeUnsafe("2027-01-14T12:00:00Z"))
        );

        const layer = Layer.mergeAll(
          memoryPlanStoreLayer.pipe(
            Layer.provideMerge(SecureRandom.layerWebCrypto)
          ),
          Layer.succeed(
            TrainingHistory,
            TrainingHistory.of({
              connected: () => Effect.succeed(scenario.connected),
              recent: (athlete, window) =>
                Ref.update(asked, (all) => [
                  ...all,
                  { athlete, ...window },
                ]).pipe(
                  Effect.andThen(
                    scenario.connected
                      ? Effect.succeed({
                          ...window,
                          workouts: [
                            {
                              durationSeconds: 1800,
                              sport: "trail-run" as const,
                              startedOn: "2027-01-05",
                            },
                          ],
                        })
                      : Effect.fail(new SuuntoNotConnected())
                  )
                ),
            })
          )
        );

        const result = yield* Effect.gen(function* request() {
          const store = yield* PlanStore;

          const record = yield* store.create(owner, {
            daysPerWeek: 3,
            notes: "",
            sports: ["run"],
            startsOn: "2027-01-04",
            title: "Spring 10K",
            weeks: 8,
          });

          yield* store.complete(record.id, yield* identifyDraft(draft));

          if (scenario.role === "active") {
            yield* store.activate(owner, record.id);
          }

          return yield* planProgress
            .handler({ planId: record.id })
            .pipe(
              Effect.provideService(
                CurrentAthlete,
                scenario.caller === "owner" ? owner : athleteId("b")
              ),
              Effect.result
            );
        }).pipe(Effect.provide(layer));

        const outcome = expected(scenario);
        const windows = yield* Ref.get(asked);

        expect(
          Result.match(result, {
            onFailure: (failure) => failure._tag,
            onSuccess: () => "progress",
          })
        ).toBe(outcome);
        expect(windows.every((window) => window.athlete === owner)).toBe(true);

        if (outcome === "progress") {
          expect(windows).toStrictEqual([
            { athlete: owner, from: "2027-01-05", to: "2027-01-15" },
          ]);
          expect(
            Result.getOrUndefined(result)?.sessions.map((entry) => entry.state)
          ).toStrictEqual([
            "done",
            "missed",
            "missed",
            "upcoming",
            "upcoming",
            "upcoming",
            "upcoming",
            "upcoming",
          ]);
          expect(Result.getOrUndefined(result)?.done).toBe(1);
          expect(Result.getOrUndefined(result)?.due).toBe(3);
        }
      }),
    { arbitrary: { runs: 50 } }
  );
});
