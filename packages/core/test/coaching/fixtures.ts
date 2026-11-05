import { DateTime, Schema } from "effect";

import type { PlanPolicy } from "../../src/coaching/plan-rules.js";
import { weekMinutes } from "../../src/coaching/plan-rules.js";
import type {
  PlanDraft,
  PlanWeek,
  TrainingGoal,
  TrainingHistoryData,
} from "../../src/coaching/training.js";

export const GeneratedPolicy = Schema.Struct({
  baselineFloorMinutes: Schema.Int.check(
    Schema.isBetween({ maximum: 300, minimum: 60 })
  ),
  baselineWeeks: Schema.Int.check(Schema.isBetween({ maximum: 8, minimum: 1 })),
  rampRatio: Schema.Finite.check(
    Schema.isBetween({ maximum: 0.3, minimum: 0 })
  ),
});

export const GeneratedGoal = Schema.Struct({
  daysPerWeek: Schema.Int.check(Schema.isBetween({ maximum: 7, minimum: 2 })),
  startOffsetDays: Schema.Int.check(
    Schema.isBetween({ maximum: 3650, minimum: 0 })
  ),
  weeks: Schema.Int.check(Schema.isBetween({ maximum: 24, minimum: 1 })),
});

export const GeneratedWorkouts = Schema.Array(
  Schema.Struct({
    daysBefore: Schema.Int.check(Schema.isBetween({ maximum: 90, minimum: 0 })),
    minutes: Schema.Int.check(Schema.isBetween({ maximum: 60, minimum: 1 })),
  })
).check(Schema.isMaxLength(14));

export const GeneratedLoads = Schema.Array(
  Schema.Finite.check(Schema.isBetween({ maximum: 1, minimum: 0 }))
).check(Schema.isMinLength(24), Schema.isMaxLength(24));

const EPOCH = DateTime.makeUnsafe("2024-01-01T00:00:00Z");

const isoDate = (offsetDays: number) =>
  DateTime.formatIsoDateUtc(DateTime.add(EPOCH, { days: offsetDays }));

export const policyFrom = (policy: typeof GeneratedPolicy.Type): PlanPolicy =>
  policy;

export const goalFrom = (goal: typeof GeneratedGoal.Type): TrainingGoal => ({
  daysPerWeek: goal.daysPerWeek,
  event: "half-marathon",
  notes: "",
  startsOn: isoDate(goal.startOffsetDays + 120),
  weeks: goal.weeks,
});

export const historyFrom = (
  goal: TrainingGoal,
  workouts: typeof GeneratedWorkouts.Type
): TrainingHistoryData => {
  const start = DateTime.makeUnsafe(`${goal.startsOn}T00:00:00Z`);

  const dated = workouts.map((workout) => ({
    durationSeconds: workout.minutes * 60,
    sport: "run" as const,
    startedOn: DateTime.formatIsoDateUtc(
      DateTime.subtract(start, { days: workout.daysBefore })
    ),
  }));

  return {
    from: DateTime.formatIsoDateUtc(DateTime.subtract(start, { days: 90 })),
    to: goal.startsOn,
    workouts: dated,
  };
};

const SESSION_MAX_MINUTES = 360;

const SESSION_MIN_MINUTES = 5;

export const weekOf = (
  week: number,
  totalMinutes: number,
  days: number
): PlanWeek => {
  const usable = Math.max(
    1,
    Math.min(days, Math.floor(totalMinutes / SESSION_MIN_MINUTES))
  );

  const base = Math.floor(totalMinutes / usable);
  const remainder = totalMinutes % usable;

  return {
    focus: `Week ${week}`,
    sessions: Array.from({ length: usable }, (_, index) => ({
      day: index + 1,
      description: "Steady aerobic running",
      durationMinutes: Math.min(
        SESSION_MAX_MINUTES,
        Math.max(SESSION_MIN_MINUTES, base + (index < remainder ? 1 : 0))
      ),
      kind: "easy" as const,
      sport: "run" as const,
    })),
    week,
  };
};

export const conservativeDraft = (
  goal: TrainingGoal,
  baseline: number,
  policy: PlanPolicy,
  loads: readonly number[]
): PlanDraft => {
  let peak = baseline;
  const weeks: PlanWeek[] = [];

  for (let index = 0; index < goal.weeks; index += 1) {
    const allowed = Math.floor(peak * (1 + policy.rampRatio));

    const target = Math.max(
      SESSION_MIN_MINUTES,
      Math.floor((loads[index] ?? 1) * allowed)
    );

    const week = weekOf(index + 1, Math.min(target, allowed), goal.daysPerWeek);
    weeks.push(week);
    peak = Math.max(peak, weekMinutes(week));
  }

  return { rationale: "Generated conservative plan", weeks };
};
