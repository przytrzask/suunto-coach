import { DateTime, Schema } from "effect";

import { MAX_DETAILED_WEEKS } from "./training.js";
import type {
  PlanDraft,
  PlanPhase,
  PlanWeek,
  TrainingGoal,
  TrainingHistoryData,
} from "./training.js";

export const PlanPolicySchema = Schema.Struct({
  baselineFloorMinutes: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  baselineWeeks: Schema.Int.check(
    Schema.isBetween({ maximum: 12, minimum: 1 })
  ),
  rampRatio: Schema.Finite.check(Schema.isBetween({ maximum: 1, minimum: 0 })),
});

export type PlanPolicy = typeof PlanPolicySchema.Type;

export const PlanViolationSchema = Schema.TaggedUnion({
  PhaseRampTooSteep: {
    allowedMinutes: Schema.Int,
    phase: Schema.String,
    receivedMinutes: Schema.Int,
  },
  PhasesDontCoverPlan: {
    expectedWeeks: Schema.Int,
    gapOrOverlapAt: Schema.Int,
  },
  RampTooSteep: {
    allowedMinutes: Schema.Int,
    receivedMinutes: Schema.Int,
    week: Schema.Int,
  },
  TooManyTrainingDays: {
    allowed: Schema.Int,
    received: Schema.Int,
    week: Schema.Int,
  },
  WeeksOutOfOrder: { week: Schema.Int },
  WrongWeekCount: { expected: Schema.Int, received: Schema.Int },
});

const {
  PhaseRampTooSteep,
  PhasesDontCoverPlan,
  RampTooSteep,
  TooManyTrainingDays,
  WeeksOutOfOrder,
  WrongWeekCount,
} = PlanViolationSchema.cases;

export type PlanViolation = typeof PlanViolationSchema.Type;

const DAY_MS = 86_400_000;

const dayNumber = (isoDate: string) =>
  Math.floor(
    DateTime.toEpochMillis(DateTime.makeUnsafe(`${isoDate}T00:00:00Z`)) / DAY_MS
  );

export const weekMinutes = (week: PlanWeek) =>
  week.sessions.reduce((total, session) => total + session.durationMinutes, 0);

export const trainingDays = (week: PlanWeek) =>
  new Set(week.sessions.map((session) => session.day)).size;

export const baselineWeeklyMinutes = (
  history: TrainingHistoryData,
  goal: TrainingGoal,
  policy: PlanPolicy
) => {
  const end = dayNumber(goal.startsOn);
  const start = end - policy.baselineWeeks * 7;

  const seconds = history.workouts
    .filter((workout) => {
      const day = dayNumber(workout.startedOn);

      return day >= start && day < end;
    })
    .reduce((total, workout) => total + workout.durationSeconds, 0);

  return Math.max(
    policy.baselineFloorMinutes,
    Math.round(seconds / 60 / policy.baselineWeeks)
  );
};

export const detailedWeekCount = (goal: TrainingGoal) =>
  Math.min(goal.weeks, MAX_DETAILED_WEEKS);

export const phaseAllowedMinutes = (
  baseline: number,
  policy: PlanPolicy,
  toWeek: number
) => Math.floor(baseline * (1 + policy.rampRatio) ** toWeek);

const firstCoverageBreak = (
  phases: readonly PlanPhase[],
  weeks: number
): number | undefined => {
  let next = 1;

  for (const phase of phases) {
    if (phase.fromWeek !== next || phase.toWeek < phase.fromWeek) {
      return Math.min(next, phase.fromWeek);
    }

    next = phase.toWeek + 1;
  }

  return next === weeks + 1 ? undefined : Math.min(next, weeks + 1);
};

const phaseViolations = (
  phases: readonly PlanPhase[],
  goal: TrainingGoal,
  baseline: number,
  policy: PlanPolicy
): PlanViolation[] => {
  const breakAt = firstCoverageBreak(phases, goal.weeks);

  const coverage =
    breakAt === undefined
      ? []
      : [
          PhasesDontCoverPlan.make({
            expectedWeeks: goal.weeks,
            gapOrOverlapAt: breakAt,
          }),
        ];

  return [
    ...coverage,
    ...phases.flatMap((phase) => {
      const allowed = phaseAllowedMinutes(baseline, policy, phase.toWeek);

      return phase.weeklyMinutes.high > allowed
        ? [
            PhaseRampTooSteep.make({
              allowedMinutes: allowed,
              phase: phase.name,
              receivedMinutes: phase.weeklyMinutes.high,
            }),
          ]
        : [];
    }),
  ];
};

export const checkPlan = (
  draft: PlanDraft,
  goal: TrainingGoal,
  history: TrainingHistoryData,
  policy: PlanPolicy
): readonly PlanViolation[] => {
  const violations: PlanViolation[] = [];

  const expectedWeeks = detailedWeekCount(goal);

  if (draft.weeks.length !== expectedWeeks) {
    violations.push(
      WrongWeekCount.make({
        expected: expectedWeeks,
        received: draft.weeks.length,
      })
    );
  }

  const baseline = baselineWeeklyMinutes(history, goal, policy);
  let peak = baseline;

  for (const [index, week] of draft.weeks.entries()) {
    if (week.week !== index + 1) {
      violations.push(WeeksOutOfOrder.make({ week: week.week }));
    }

    const days = trainingDays(week);

    if (days > goal.daysPerWeek) {
      violations.push(
        TooManyTrainingDays.make({
          allowed: goal.daysPerWeek,
          received: days,
          week: week.week,
        })
      );
    }

    const minutes = weekMinutes(week);
    const allowed = Math.floor(peak * (1 + policy.rampRatio));

    if (minutes > allowed) {
      violations.push(
        RampTooSteep.make({
          allowedMinutes: allowed,
          receivedMinutes: minutes,
          week: week.week,
        })
      );
    }

    peak = Math.max(peak, Math.min(minutes, allowed));
  }

  return [
    ...violations,
    ...phaseViolations(draft.phases, goal, baseline, policy),
  ];
};
