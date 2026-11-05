import { DateTime, Schema } from "effect";

import type {
  PlanDraft,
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

const { RampTooSteep, TooManyTrainingDays, WeeksOutOfOrder, WrongWeekCount } =
  PlanViolationSchema.cases;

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

export const checkPlan = (
  draft: PlanDraft,
  goal: TrainingGoal,
  history: TrainingHistoryData,
  policy: PlanPolicy
): readonly PlanViolation[] => {
  const violations: PlanViolation[] = [];

  if (draft.weeks.length !== goal.weeks) {
    violations.push(
      WrongWeekCount.make({
        expected: goal.weeks,
        received: draft.weeks.length,
      })
    );
  }

  let peak = baselineWeeklyMinutes(history, goal, policy);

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

  return violations;
};
