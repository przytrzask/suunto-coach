import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import {
  PlanViolationSchema,
  baselineWeeklyMinutes,
  checkPlan,
  weekMinutes,
} from "../../src/coaching/plan-rules.js";
import { IsoDateSchema } from "../../src/coaching/training.js";
import type { DraftWeek } from "../../src/coaching/training.js";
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

const {
  PhaseRampTooSteep,
  PhasesDontCoverPlan,
  RampTooSteep,
  TooManyTrainingDays,
  WrongWeekCount,
} = PlanViolationSchema.cases;

const Fraction = Schema.Finite.check(
  Schema.isBetween({ maximum: 1, minimum: 0 })
);

const peakBefore = (weeks: readonly DraftWeek[], baseline: number) => {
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

      const target = Math.min(
        draft.weeks.length - 1,
        Math.floor(pick * draft.weeks.length)
      );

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
    "reports a plan whose detailed weeks are not the first four or fewer weeks of the goal",
    {
      generatedGoal: GeneratedGoal,
      generatedPolicy: GeneratedPolicy,
      loads: GeneratedLoads,
      received: Schema.Int.check(Schema.isBetween({ maximum: 4, minimum: 0 })),
    },
    ({ generatedGoal, generatedPolicy, loads, received }) => {
      const goal = goalFrom(generatedGoal);
      const policy = policyFrom(generatedPolicy);
      const history = historyFrom(goal, []);
      const expected = Math.min(goal.weeks, 4);

      const draft = conservativeDraft(
        goal,
        policy.baselineFloorMinutes,
        policy,
        loads
      );

      const weeks = Array.from(
        { length: received },
        (_, index) =>
          draft.weeks[index] ??
          weekOf(index + 1, policy.baselineFloorMinutes, 1)
      );

      const violations = checkPlan({ ...draft, weeks }, goal, history, policy);
      const wrongCount = WrongWeekCount.make({ expected, received });

      if (received === expected) {
        expect(violations).not.toContainEqual(wrongCount);
      } else {
        expect(violations).toContainEqual(wrongCount);
      }
    },
    { arbitrary: { runs: 300 } }
  );

  it.prop(
    "reports the first week where the phases leave a gap or overlap",
    {
      cut: Fraction,
      generatedGoal: GeneratedGoal,
      generatedPolicy: GeneratedPolicy,
      loads: GeneratedLoads,
      shift: Schema.Int.check(Schema.isBetween({ maximum: 3, minimum: -3 })),
    },
    ({ cut, generatedGoal, generatedPolicy, loads, shift }) => {
      const goal = goalFrom(generatedGoal);
      const policy = policyFrom(generatedPolicy);
      const history = historyFrom(goal, []);

      const draft = conservativeDraft(
        goal,
        policy.baselineFloorMinutes,
        policy,
        loads
      );

      const target = Math.min(
        draft.phases.length - 1,
        Math.floor(cut * draft.phases.length)
      );

      const original = draft.phases[target];

      if (original === undefined) {
        return;
      }

      const phases = draft.phases.map((phase, index) =>
        index === target
          ? {
              ...phase,
              toWeek: Math.max(phase.fromWeek, phase.toWeek + shift),
            }
          : phase
      );

      const moved = (phases[target]?.toWeek ?? 0) - original.toWeek;

      const coverage = checkPlan(
        { ...draft, phases },
        goal,
        history,
        policy
      ).filter(PlanViolationSchema.guards.PhasesDontCoverPlan);

      if (moved === 0) {
        expect(coverage).toStrictEqual([]);
      } else {
        expect(coverage).toStrictEqual([
          PhasesDontCoverPlan.make({
            expectedWeeks: goal.weeks,
            gapOrOverlapAt: Math.min(
              original.toWeek + 1 + moved,
              original.toWeek + 1,
              goal.weeks + 1
            ),
          }),
        ]);
      }
    },
    { arbitrary: { runs: 300 } }
  );

  it.prop(
    "reports a phase whose weekly target outgrows the ramp from the baseline",
    {
      excess: Schema.Int.check(Schema.isBetween({ maximum: 600, minimum: 1 })),
      generatedGoal: GeneratedGoal,
      generatedPolicy: GeneratedPolicy,
      loads: GeneratedLoads,
      pick: Fraction,
      workouts: GeneratedWorkouts,
    },
    ({ excess, generatedGoal, generatedPolicy, loads, pick, workouts }) => {
      const goal = goalFrom(generatedGoal);
      const policy = policyFrom(generatedPolicy);
      const history = historyFrom(goal, workouts);
      const baseline = baselineWeeklyMinutes(history, goal, policy);
      const draft = conservativeDraft(goal, baseline, policy, loads);

      const target = Math.min(
        draft.phases.length - 1,
        Math.floor(pick * draft.phases.length)
      );

      const original = draft.phases[target];

      if (original === undefined) {
        return;
      }

      const allowed = Math.floor(
        baseline * (1 + policy.rampRatio) ** original.toWeek
      );

      const phases = draft.phases.map((phase, index) =>
        index === target
          ? {
              ...phase,
              weeklyMinutes: {
                high: allowed + excess,
                low: phase.weeklyMinutes.low,
              },
            }
          : phase
      );

      expect(
        checkPlan({ ...draft, phases }, goal, history, policy)
      ).toStrictEqual([
        PhaseRampTooSteep.make({
          allowedMinutes: allowed,
          phase: original.name,
          receivedMinutes: allowed + excess,
        }),
      ]);
    },
    { arbitrary: { runs: 300 } }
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

      const target = Math.min(
        draft.weeks.length - 1,
        Math.floor(pick * draft.weeks.length)
      );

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
