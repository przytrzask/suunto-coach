import { DateTime, Option, Schema } from "effect";

export const AthleteIdSchema = Schema.NonEmptyString.pipe(
  Schema.brand("AthleteId")
);

export type AthleteId = typeof AthleteIdSchema.Type;

export const PlanIdSchema = Schema.String.check(Schema.isUUID(4)).pipe(
  Schema.brand("PlanId")
);

export type PlanId = typeof PlanIdSchema.Type;

const isCalendarDate = (input: string) =>
  Option.match(DateTime.make(`${input}T00:00:00Z`), {
    onNone: () => false,
    onSome: (date) => DateTime.formatIsoDateUtc(date) === input,
  });

export const IsoDateSchema = Schema.String.check(
  Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/u),
  Schema.makeFilter(isCalendarDate, {
    description: "an existing calendar date",
  })
).annotate({ description: "Calendar date as YYYY-MM-DD" });

const NonNegativeInt = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

export const SportSchema = Schema.Literals([
  "run",
  "trail-run",
  "ride",
  "swim",
  "strength",
  "other",
]);

export type Sport = typeof SportSchema.Type;

export const WorkoutSchema = Schema.Struct({
  averageHeartRate: Schema.optionalKey(NonNegativeInt),
  distanceMeters: Schema.optionalKey(NonNegativeInt),
  durationSeconds: NonNegativeInt,
  sport: SportSchema,
  startedOn: IsoDateSchema,
});

export type Workout = typeof WorkoutSchema.Type;

export const TrainingHistorySchema = Schema.Struct({
  from: IsoDateSchema,
  to: IsoDateSchema,
  workouts: Schema.Array(WorkoutSchema).check(Schema.isMaxLength(500)),
});

export type TrainingHistoryData = typeof TrainingHistorySchema.Type;

export const GoalEventSchema = Schema.Literals([
  "5k",
  "10k",
  "half-marathon",
  "marathon",
  "trail-race",
  "general-fitness",
]);

export const TrainingGoalSchema = Schema.Struct({
  daysPerWeek: Schema.Int.check(Schema.isBetween({ maximum: 7, minimum: 2 })),
  event: GoalEventSchema,
  notes: Schema.String.check(Schema.isMaxLength(1000)),
  startsOn: IsoDateSchema,
  weeks: Schema.Int.check(Schema.isBetween({ maximum: 24, minimum: 1 })),
});

export type TrainingGoal = typeof TrainingGoalSchema.Type;

export const SessionKindSchema = Schema.Literals([
  "easy",
  "long",
  "tempo",
  "intervals",
  "recovery",
  "strength",
  "cross-training",
]);

export const PlannedSessionSchema = Schema.Struct({
  day: Schema.Int.check(Schema.isBetween({ maximum: 7, minimum: 1 })),
  description: Schema.String.check(Schema.isMaxLength(600)),
  durationMinutes: Schema.Int.check(
    Schema.isBetween({ maximum: 360, minimum: 5 })
  ),
  kind: SessionKindSchema,
  sport: SportSchema,
});

export type PlannedSession = typeof PlannedSessionSchema.Type;

export const PlanWeekSchema = Schema.Struct({
  focus: Schema.String.check(Schema.isMaxLength(200)),
  sessions: Schema.Array(PlannedSessionSchema).check(Schema.isMaxLength(14)),
  week: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
});

export type PlanWeek = typeof PlanWeekSchema.Type;

export const PlanDraftSchema = Schema.Struct({
  rationale: Schema.String.check(Schema.isMaxLength(2000)),
  weeks: Schema.Array(PlanWeekSchema).check(Schema.isMaxLength(24)),
});

export type PlanDraft = typeof PlanDraftSchema.Type;
