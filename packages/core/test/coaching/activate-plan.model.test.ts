import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Match, Result, Schema } from "effect";
import * as SecureRandom from "effect/crypto/SecureRandom";

import { listPlans } from "../../src/coaching/coaching.js";
import { memoryPlanStoreLayer } from "../../src/coaching/memory-plan-store.js";
import { activatePlan } from "../../src/coaching/plan-blocks.js";
import { CurrentAthlete, PlanStore } from "../../src/coaching/ports.js";
import type {
  AthleteId,
  IdentifiedDraft,
  PlanId,
  TrainingGoal,
} from "../../src/coaching/training.js";
import { AthleteIdSchema } from "../../src/coaching/training.js";

const athleteId = Schema.decodeSync(AthleteIdSchema);

const ATHLETES = [athleteId("a"), athleteId("b")] as const;

const goal: TrainingGoal = {
  daysPerWeek: 3,
  notes: "",
  sports: ["run"],
  startsOn: "2027-01-04",
  title: "Spring 10K",
  weeks: 8,
};

const draft: IdentifiedDraft = {
  phases: [
    {
      focus: "Aerobic base",
      fromWeek: 1,
      name: "Base",
      toWeek: 8,
      weeklyMinutes: { high: 200, low: 120 },
    },
  ],
  rationale: "Build easy volume.",
  weeks: [],
};

const PLANS_PER_ATHLETE = 10;

const Who = Schema.Literals([0, 1]);

const PlanRef = Schema.Int.check(Schema.isBetween({ maximum: 9, minimum: 0 }));

const CommandSchema = Schema.Union([
  Schema.TaggedStruct("Create", { athlete: Who, ready: Schema.Boolean }),
  Schema.TaggedStruct("Complete", { plan: PlanRef }),
  Schema.TaggedStruct("Activate", {
    athlete: Who,
    ofOtherAthlete: Schema.Boolean,
    plan: PlanRef,
  }),
]);

type Command = typeof CommandSchema.Type;

interface ModelPlan {
  readonly id: PlanId;
  readonly owner: AthleteId;
  ready: boolean;
  role: "draft" | "active";
}

const outcomeFor = (
  plans: readonly ModelPlan[],
  who: AthleteId,
  id: PlanId
) => {
  const plan = plans.find((candidate) => candidate.id === id);

  if (plan === undefined || plan.owner !== who) {
    return "UnknownPlan";
  }

  return plan.ready ? "active" : "PlanNotReady";
};

const step = (plans: ModelPlan[], command: Command) =>
  Effect.gen(function* runStep() {
    const store = yield* PlanStore;

    yield* Match.valueTags(command, {
      Activate: ({ athlete, ofOtherAthlete, plan }) =>
        Effect.gen(function* activate() {
          const who = ATHLETES[athlete];

          const candidates = plans.filter(
            (candidate) => (candidate.owner === who) !== ofOtherAthlete
          );

          const target = candidates[plan % Math.max(candidates.length, 1)];

          if (target === undefined) {
            return;
          }

          const expected = outcomeFor(plans, who, target.id);

          const result = yield* activatePlan
            .handler({ planId: target.id })
            .pipe(Effect.provideService(CurrentAthlete, who), Effect.result);

          const observed = Result.match(result, {
            onFailure: (failure) => failure._tag,
            onSuccess: (record) => record.role,
          });

          expect(observed).toBe(expected);

          if (expected === "active") {
            for (const other of plans) {
              if (other.owner === who) {
                other.role = other.id === target.id ? "active" : "draft";
              }
            }
          }
        }),
      Complete: ({ plan }) =>
        Effect.gen(function* complete() {
          const target = plans[plan % Math.max(plans.length, 1)];

          if (target === undefined) {
            return;
          }

          yield* store.complete(target.id, draft);
          target.ready = true;
        }),
      Create: ({ athlete, ready }) =>
        Effect.gen(function* create() {
          const owner = ATHLETES[athlete];

          if (
            plans.filter((plan) => plan.owner === owner).length >=
            PLANS_PER_ATHLETE
          ) {
            return;
          }

          const record = yield* store.create(owner, goal);

          if (ready) {
            yield* store.complete(record.id, draft);
          }

          plans.push({ id: record.id, owner, ready, role: "draft" });
        }),
    });
  });

const rolesOf = (plans: readonly ModelPlan[], who: AthleteId) =>
  new Map(
    plans.flatMap((plan) =>
      plan.owner === who ? [[plan.id, plan.role] as const] : []
    )
  );

describe("activating a plan", () => {
  it.effect.prop(
    "keeps at most one active plan per athlete, activates only the athlete's own ready plans, and never changes another athlete's plans",
    {
      commands: Schema.Array(CommandSchema).check(
        Schema.isMinLength(10),
        Schema.isMaxLength(30)
      ),
    },
    ({ commands }) =>
      Effect.gen(function* checkActivation() {
        const plans: ModelPlan[] = [];

        for (const command of commands) {
          yield* step(plans, command);

          for (const who of ATHLETES) {
            const listed = yield* listPlans
              .handler({})
              .pipe(Effect.provideService(CurrentAthlete, who));

            expect(
              listed.filter((plan) => plan.role === "active").length
            ).toBeLessThanOrEqual(1);
            expect(
              new Map(listed.map((plan) => [plan.id, plan.role]))
            ).toStrictEqual(rolesOf(plans, who));
          }
        }
      }).pipe(
        Effect.provide(
          memoryPlanStoreLayer.pipe(Layer.provide(SecureRandom.layerWebCrypto))
        )
      ),
    { arbitrary: { runs: 200 } }
  );
});
