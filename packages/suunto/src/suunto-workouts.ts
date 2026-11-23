import { TrainingHistoryUnavailable } from "@rat-stack/core";
import type { Sport, Workout } from "@rat-stack/core/contracts";
import { IsoDateSchema } from "@rat-stack/core/contracts";
import { DateTime, Effect, Option, Schema } from "effect";

export const LIST_WORKOUTS_TOOL = "list_user_workouts";

export const SUUNTO_WINDOW_DAYS = 28;

export const SUUNTO_PAGE_LIMIT = 100;

export const SuuntoWorkoutSchema = Schema.Struct({
  activityName: Schema.String,
  hrAvgValue: Schema.optionalKey(Schema.Finite),
  startTime: Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}T/u)),
  totalDistance: Schema.optionalKey(Schema.Finite),
  totalTimeSeconds: Schema.Finite,
  workoutId: Schema.String,
});

export type SuuntoWorkout = typeof SuuntoWorkoutSchema.Type;

const SuuntoWorkoutListText = Schema.fromJsonString(
  Schema.Array(SuuntoWorkoutSchema)
);

const ToolResultSchema = Schema.Struct({
  content: Schema.Array(
    Schema.Struct({
      text: Schema.optionalKey(Schema.String),
      type: Schema.String,
    })
  ),
  isError: Schema.optionalKey(Schema.Boolean),
});

const sportRules: readonly (readonly [RegExp, Sport])[] = [
  [/trail/iu, "trail-run"],
  [/run/iu, "run"],
  [/cycl|bik|ride/iu, "ride"],
  [/swim/iu, "swim"],
  [/strength|weight|gym/iu, "strength"],
];

export const sportOf = (activityName: string): Sport =>
  sportRules.find(([pattern]) => pattern.test(activityName))?.[1] ?? "other";

const wholeNonNegative = (value: number) => Math.max(0, Math.round(value));

export const toWorkout = (
  suunto: SuuntoWorkout,
  startedOn: string
): Workout => {
  const workout: Workout = {
    durationSeconds: wholeNonNegative(suunto.totalTimeSeconds),
    sport: sportOf(suunto.activityName),
    startedOn,
  };

  const withDistance =
    suunto.totalDistance === undefined
      ? workout
      : { ...workout, distanceMeters: wholeNonNegative(suunto.totalDistance) };

  return suunto.hrAvgValue === undefined
    ? withDistance
    : {
        ...withDistance,
        averageHeartRate: wholeNonNegative(suunto.hrAvgValue),
      };
};

const unavailable = (cause: string) =>
  new TrainingHistoryUnavailable({ cause, phase: "decode" });

export const workoutsFromToolResult = Effect.fn(
  "SuuntoWorkouts.fromToolResult"
)(function* workoutsFromToolResult(result: Schema.Json) {
  const decoded = yield* Schema.decodeUnknownEffect(ToolResultSchema)(
    result
  ).pipe(
    Effect.mapError(() =>
      unavailable(
        `${LIST_WORKOUTS_TOOL} returned something other than an MCP tool result`
      )
    )
  );

  const text = decoded.content.find((item) => item.type === "text")?.text;

  if (decoded.isError === true || text === undefined) {
    return yield* new TrainingHistoryUnavailable({
      cause: `${LIST_WORKOUTS_TOOL} reported an error or returned no text`,
      phase: "call",
    });
  }

  const listed = yield* Schema.decodeEffect(SuuntoWorkoutListText)(text).pipe(
    Effect.mapError(() =>
      unavailable(
        `${LIST_WORKOUTS_TOOL} text is not a workout list with workoutId, startTime, activityName and totalTimeSeconds`
      )
    )
  );

  const workouts: { readonly id: string; readonly workout: Workout }[] = [];

  for (const suunto of listed) {
    const startedOn = Schema.decodeOption(IsoDateSchema)(
      suunto.startTime.slice(0, 10)
    );

    if (Option.isSome(startedOn)) {
      workouts.push({
        id: suunto.workoutId,
        workout: toWorkout(suunto, startedOn.value),
      });
    }
  }

  return workouts;
});

const dayStart = (isoDate: string) =>
  DateTime.makeUnsafe(`${isoDate}T00:00:00Z`);

const suuntoDateTime = (instant: DateTime.Utc) =>
  DateTime.formatIso(instant).slice(0, 19);

export const fetchRange = (window: {
  readonly from: string;
  readonly to: string;
}) => ({
  from: DateTime.formatIsoDateUtc(
    DateTime.subtract(dayStart(window.from), { days: 1 })
  ),
  to: DateTime.formatIsoDateUtc(DateTime.add(dayStart(window.to), { days: 1 })),
});

export const suuntoWindows = (from: string, to: string) => {
  const windows: { readonly startDate: string; readonly endDate: string }[] =
    [];

  const end = dayStart(to);
  let start = dayStart(from);

  while (DateTime.isLessThan(start, end)) {
    const next = DateTime.min(
      end,
      DateTime.add(start, { days: SUUNTO_WINDOW_DAYS })
    );

    windows.push({
      endDate: suuntoDateTime(next),
      startDate: suuntoDateTime(start),
    });
    start = next;
  }

  return windows;
};
