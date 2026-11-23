import { DateTime, Schema } from "effect";

import type { Sport, TrainingHistoryData } from "./training.js";
import { IsoDateSchema, SportSchema } from "./training.js";

export const SUMMARY_MAX_WEEKS = 12;

export const WeekTotalSchema = Schema.Struct({
  minutes: Schema.Int,
  sessions: Schema.Int,
  sports: Schema.Array(SportSchema),
  weekStarting: IsoDateSchema,
});

export type WeekTotal = typeof WeekTotalSchema.Type;

export const TrainingSummarySchema = Schema.Struct({
  from: IsoDateSchema,
  to: IsoDateSchema,
  weeks: Schema.Array(WeekTotalSchema),
});

export type TrainingSummary = typeof TrainingSummarySchema.Type;

export const mondayOf = (isoDate: string) => {
  const date = DateTime.makeUnsafe(`${isoDate}T00:00:00Z`);
  const weekday = (DateTime.getPartUtc(date, "weekDay") + 6) % 7;

  return DateTime.formatIsoDateUtc(DateTime.subtract(date, { days: weekday }));
};

export const weeklyTotals = (
  history: TrainingHistoryData
): readonly WeekTotal[] => {
  const weeks = new Map<
    string,
    { minutes: number; sessions: number; sports: ReadonlySet<Sport> }
  >();

  for (const workout of history.workouts) {
    const key = mondayOf(workout.startedOn);

    const current = weeks.get(key) ?? {
      minutes: 0,
      sessions: 0,
      sports: new Set<Sport>(),
    };

    weeks.set(key, {
      minutes: current.minutes + Math.round(workout.durationSeconds / 60),
      sessions: current.sessions + 1,
      sports: new Set([...current.sports, workout.sport]),
    });
  }

  return [...weeks.entries()]
    .map(([weekStarting, total]) => ({
      minutes: total.minutes,
      sessions: total.sessions,
      sports: SportSchema.literals.filter((sport) => total.sports.has(sport)),
      weekStarting,
    }))
    .toSorted((left, right) =>
      left.weekStarting.localeCompare(right.weekStarting)
    );
};
