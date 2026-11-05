import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import {
  PlanViolationSchema,
  baselineWeeklyMinutes,
  checkPlan,
  weekMinutes,
} from "../../src/coaching/plan-rules.js";
import { IsoDateSchema } from "../../src/coaching/training.js";
import type { PlanWeek } from "../../src/coaching/training.js";
import {
  GeneratedGoal,
  GeneratedLoads,
  GeneratedPolicy,
  GeneratedWorkouts,
  conservativeDraft,
  goalFrom,
  historyFrom,
  policyFrom,
  weekOf,
} from "./fixtures.js";

const { RampTooSteep, TooManyTrainingDays, WrongWeekCount } =
  PlanViolationSchema.cases;

const peakBefore = (weeks: readonly PlanWeek[], baseline: number) => {
  let peak = baseline;

  for (const week of weeks) {
    peak = Math.max(peak, weekMinutes(week));
  }

  return peak;
};

describe("plan rules", () => {
  it.prop(
    "accepts every plan that stays within the ramp and the training days",
    {
      generatedGoal: GeneratedGoal,
      generatedPolicy: GeneratedPolicy,
      loads: GeneratedLoads,
      workouts: GeneratedWorkouts,
    },
    ({ generatedGoal, generatedPolicy, loads, workouts }) => {
      const goal = goalFrom(generatedGoal);
      const policy = policyFrom(generatedPolicy);
      const history = historyFrom(goal, workouts);

      const draft = conservativeDraft(
        goal,
        baselineWeeklyMinutes(history, goal, policy),
        policy,
        loads
      );

      expect(checkPlan(draft, goal, history, policy)).toStrictEqual([]);
    },
    { arbitrary: { runs: 300 } }
  );

  it.prop(
    "reports the first week that climbs above the ramp",
    {
      excess: Schema.Int.check(Schema.isBetween({ maximum: 600, minimum: 1 })),
      generatedGoal: GeneratedGoal,
      generatedPolicy: GeneratedPolicy,
      loads: GeneratedLoads,
      pick: Schema.Finite.check(Schema.isBetween({ maximum: 1, minimum: 0 })),
      workouts: GeneratedWorkouts,
    },
    ({ excess, generatedGoal, generatedPolicy, loads, pick, workouts }) => {
      const goal = goalFrom({ ...generatedGoal, daysPerWeek: 7 });
      const policy = policyFrom(generatedPolicy);
      const history = historyFrom(goal, workouts);
      const baseline = baselineWeeklyMinutes(history, goal, policy);
      const draft = conservativeDraft(goal, baseline, policy, loads);
      const target = Math.min(goal.weeks - 1, Math.floor(pick * goal.weeks));

      const peak = peakBefore(draft.weeks.slice(0, target), baseline);

      const allowed = Math.floor(peak * (1 + policy.rampRatio));
      const steep = weekOf(target + 1, allowed + excess, 7);

      const weeks = draft.weeks.map((week, index) =>
        index === target ? steep : week
      );

      const violations = checkPlan({ ...draft, weeks }, goal, history, policy);

      expect(weekMinutes(steep)).toBeGreaterThan(allowed);
      expect(violations[0]).toStrictEqual(
        RampTooSteep.make({
          allowedMinutes: allowed,
          receivedMinutes: weekMinutes(steep),
          week: target + 1,
        })
      );
    },
    { arbitrary: { runs: 300 } }
  );

  it.prop(
    "reports a plan whose length differs from the goal",
    {
      generatedGoal: GeneratedGoal,
      generatedPolicy: GeneratedPolicy,
      loads: GeneratedLoads,
      shift: Schema.Int.check(Schema.isBetween({ maximum: 5, minimum: 1 })),
    },
    ({ generatedGoal, generatedPolicy, loads, shift }) => {
      const goal = goalFrom(generatedGoal);
      const policy = policyFrom(generatedPolicy);
      const history = historyFrom(goal, []);

      const draft = conservativeDraft(
        {
          ...goal,
          weeks:
            goal.weeks + shift <= 24 ? goal.weeks + shift : goal.weeks - shift,
        },
        policy.baselineFloorMinutes,
        policy,
        loads
      );

      expect(checkPlan(draft, goal, history, policy)).toContainEqual(
        WrongWeekCount.make({
          expected: goal.weeks,
          received: draft.weeks.length,
        })
      );
    }
  );

  it.prop(
    "reports a week that trains on more days than the goal allows",
    {
      generatedGoal: GeneratedGoal,
      generatedPolicy: GeneratedPolicy,
      loads: GeneratedLoads,
      pick: Schema.Finite.check(Schema.isBetween({ maximum: 1, minimum: 0 })),
    },
    ({ generatedGoal, generatedPolicy, loads, pick }) => {
      const goal = goalFrom({
        ...generatedGoal,
        daysPerWeek: Math.max(3, Math.min(6, generatedGoal.daysPerWeek)),
      });

      const policy = policyFrom(generatedPolicy);
      const history = historyFrom(goal, []);

      const draft = conservativeDraft(
        goal,
        policy.baselineFloorMinutes,
        policy,
        loads
      );

      const target = Math.min(goal.weeks - 1, Math.floor(pick * goal.weeks));
      const original = draft.weeks[target];

      const crowded = weekOf(
        target + 1,
        Math.max(
          original === undefined ? 0 : weekMinutes(original),
          (goal.daysPerWeek + 1) * 5
        ),
        goal.daysPerWeek + 1
      );

      const weeks = draft.weeks.map((week, index) =>
        index === target ? crowded : week
      );

      expect(
        checkPlan({ ...draft, weeks }, goal, history, policy)
      ).toStrictEqual([
        TooManyTrainingDays.make({
          allowed: goal.daysPerWeek,
          received: goal.daysPerWeek + 1,
          week: target + 1,
        }),
      ]);
    },
    { arbitrary: { runs: 300 } }
  );

  it("accepts only existing calendar dates", () => {
    const valid = Schema.is(IsoDateSchema);

    expect(valid("2028-02-29")).toBe(true);
    expect(valid("2026-02-29")).toBe(false);
    expect(valid("2026-13-01")).toBe(false);
    expect(valid("2026-1-01")).toBe(false);
  });
});
