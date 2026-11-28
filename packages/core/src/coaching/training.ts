import { DateTime, Option, Predicate, Schema } from "effect";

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

export const MAX_GOAL_WEEKS = 52;

export const MAX_DETAILED_WEEKS = 4;

const DAY_MS = 86_400_000;

export const daysBetween = (from: string, to: string) =>
  Math.round(
    (DateTime.toEpochMillis(DateTime.makeUnsafe(`${to}T00:00:00Z`)) -
      DateTime.toEpochMillis(DateTime.makeUnsafe(`${from}T00:00:00Z`))) /
      DAY_MS
  );

const raceInLastWeek = (goal: {
  readonly raceOn?: string;
  readonly startsOn: string;
  readonly weeks: number;
}) => {
  if (goal.raceOn === undefined) {
    return true;
  }

  const offset = daysBetween(goal.startsOn, goal.raceOn);

  return offset >= (goal.weeks - 1) * 7 && offset < goal.weeks * 7;
};

export const TrainingGoalSchema = Schema.Struct({
  daysPerWeek: Schema.Int.check(Schema.isBetween({ maximum: 7, minimum: 2 })),
  notes: Schema.String.check(Schema.isMaxLength(1000)),
  raceOn: Schema.optionalKey(IsoDateSchema),
  sports: Schema.Array(SportSchema).check(
    Schema.isMinLength(1),
    Schema.isUnique()
  ),
  startsOn: IsoDateSchema,
  title: Schema.NonEmptyString.check(Schema.isMaxLength(120)),
  weeks: Schema.Int.check(
    Schema.isBetween({ maximum: MAX_GOAL_WEEKS, minimum: 1 })
  ),
}).check(
  Schema.makeFilter(raceInLastWeek, {
    description: "a race date inside the plan's last week",
  })
);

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

export const SessionIdSchema = Schema.String.check(Schema.isUUID(4)).pipe(
  Schema.brand("SessionId")
);

export type SessionId = typeof SessionIdSchema.Type;

export const StepIntentSchema = Schema.Literals([
  "warmup",
  "work",
  "recover",
  "cooldown",
  "rest",
]);

export type StepIntent = typeof StepIntentSchema.Type;

export const StepLengthSchema = Schema.TaggedUnion({
  Distance: { meters: Schema.Int },
  Time: { seconds: Schema.Int },
  UntilLap: {},
});

export type StepLength = typeof StepLengthSchema.Type;

export const EffortLabelSchema = Schema.Literals([
  "easy",
  "steady",
  "hard",
  "max",
]);

export type EffortLabel = typeof EffortLabelSchema.Type;

const fractionRange = { high: Schema.Finite, low: Schema.Finite };

export const StepTargetSchema = Schema.TaggedUnion({
  Effort: { label: EffortLabelSchema },
  HeartRate: fractionRange,
  Open: {},
  Power: fractionRange,
  Speed: fractionRange,
});

export type StepTarget = typeof StepTargetSchema.Type;

export const StepSchema = Schema.TaggedStruct("Step", {
  intent: StepIntentSchema,
  length: StepLengthSchema,
  name: Schema.String,
  target: StepTargetSchema,
});

export type Step = typeof StepSchema.Type;

export const RepeatSchema = Schema.TaggedStruct("Repeat", {
  steps: Schema.Array(StepSchema),
  times: Schema.Int,
});

export type Repeat = typeof RepeatSchema.Type;

export const StepEntrySchema = Schema.Union([StepSchema, RepeatSchema]);

export type StepEntry = typeof StepEntrySchema.Type;

export const isRepeat = (entry: StepEntry): entry is Repeat =>
  Predicate.isTagged(entry, "Repeat");

export const stepsOf = (entries: readonly StepEntry[]): readonly Step[] =>
  entries.flatMap((entry) => (isRepeat(entry) ? entry.steps : [entry]));

export const expandedSteps = (entries: readonly StepEntry[]): readonly Step[] =>
  entries.flatMap((entry) =>
    isRepeat(entry)
      ? Array.from(
          { length: Math.max(entry.times, 0) },
          () => entry.steps
        ).flat()
      : [entry]
  );

export const stepSeconds = (step: Step): number | undefined =>
  Predicate.isTagged(step.length, "Time") ? step.length.seconds : undefined;

const draftSessionFields = {
  day: Schema.Int.check(Schema.isBetween({ maximum: 7, minimum: 1 })),
  description: Schema.String.check(Schema.isMaxLength(600)),
  durationMinutes: Schema.Int.check(
    Schema.isBetween({ maximum: 360, minimum: 5 })
  ),
  kind: SessionKindSchema,
  sport: SportSchema,
  steps: Schema.Array(StepEntrySchema),
  title: Schema.String,
};

export const DraftSessionSchema = Schema.Struct(draftSessionFields);

export type DraftSession = typeof DraftSessionSchema.Type;

export const PlannedSessionSchema = Schema.Struct({
  ...draftSessionFields,
  id: SessionIdSchema,
});

export type PlannedSession = typeof PlannedSessionSchema.Type;

const weekFields = {
  focus: Schema.String.check(Schema.isMaxLength(200)),
  week: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
};

export const DraftWeekSchema = Schema.Struct({
  ...weekFields,
  sessions: Schema.Array(DraftSessionSchema).check(Schema.isMaxLength(14)),
});

export type DraftWeek = typeof DraftWeekSchema.Type;

export const PlanWeekSchema = Schema.Struct({
  ...weekFields,
  sessions: Schema.Array(PlannedSessionSchema).check(Schema.isMaxLength(14)),
});

export type PlanWeek = typeof PlanWeekSchema.Type;

export const PlanPhaseSchema = Schema.Struct({
  focus: Schema.String.check(Schema.isMaxLength(200)),
  fromWeek: Schema.Int.check(
    Schema.isBetween({ maximum: MAX_GOAL_WEEKS, minimum: 1 })
  ),
  name: Schema.NonEmptyString.check(Schema.isMaxLength(40)),
  toWeek: Schema.Int.check(
    Schema.isBetween({ maximum: MAX_GOAL_WEEKS, minimum: 1 })
  ),
  weeklyMinutes: Schema.Struct({
    high: NonNegativeInt,
    low: NonNegativeInt,
  }).check(
    Schema.makeFilter(({ high, low }) => low <= high, {
      description: "a low weekly target no higher than the high one",
    })
  ),
});

export type PlanPhase = typeof PlanPhaseSchema.Type;

const phases = Schema.Array(PlanPhaseSchema).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(8)
);

const rationale = Schema.String.check(Schema.isMaxLength(2000));

export const PlanDraftSchema = Schema.Struct({
  phases,
  rationale,
  weeks: Schema.Array(DraftWeekSchema).check(
    Schema.isMaxLength(MAX_DETAILED_WEEKS)
  ),
});

export type PlanDraft = typeof PlanDraftSchema.Type;

export const IdentifiedDraftSchema = Schema.Struct({
  phases,
  rationale,
  weeks: Schema.Array(PlanWeekSchema).check(
    Schema.isMaxLength(MAX_DETAILED_WEEKS)
  ),
});

export type IdentifiedDraft = typeof IdentifiedDraftSchema.Type;

export const PlanOutlineSchema = Schema.Struct({ phases, rationale });

export type PlanOutline = typeof PlanOutlineSchema.Type;
