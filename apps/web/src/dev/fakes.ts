import { Coach, TrainingHistory } from "@rat-stack/core";
import type {
  PlanDraft,
  PlanWeek,
  TrainingGoal,
} from "@rat-stack/core/contracts";
import { Context, DateTime, Effect, Layer, Ref } from "effect";

export class DevSuunto extends Context.Service<
  DevSuunto,
  { readonly connected: Ref.Ref<boolean> }
>()("@rat-stack/web/DevSuunto", {
  make: Ref.make(false).pipe(Effect.map((connected) => ({ connected }))),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

const DEV_RUN_MINUTES = 45;

const DEV_RUNS_PER_WEEK = 3;

export const devTrainingHistoryLayer = Layer.effect(
  TrainingHistory,
  Effect.gen(function* makeDevTrainingHistory() {
    const { connected } = yield* DevSuunto;

    return TrainingHistory.of({
      connected: () => Ref.get(connected),
      recent: (_athlete, window) =>
        Effect.sync(() => {
          const end = DateTime.makeUnsafe(`${window.to}T00:00:00Z`);

          const workouts = Array.from(
            { length: 4 * DEV_RUNS_PER_WEEK },
            (_, index) => ({
              durationSeconds: DEV_RUN_MINUTES * 60,
              sport: "run" as const,
              startedOn: DateTime.formatIsoDateUtc(
                DateTime.subtract(end, { days: 2 * index + 1 })
              ),
            })
          );

          return { from: window.from, to: window.to, workouts };
        }),
    });
  })
);

const WEEKLY_GROWTH = 0.08;

const DELOAD_EVERY = 4;

const DELOAD_RATIO = 0.8;

const LONG_SHARE = 0.35;

const sessionsFor = (minutes: number, days: number): PlanWeek["sessions"] => {
  const long = days >= 3 ? Math.floor(minutes * LONG_SHARE) : 0;
  const easyDays = long > 0 ? days - 1 : days;
  const easyTotal = minutes - long;
  const base = Math.floor(easyTotal / easyDays);

  const easy = Array.from({ length: easyDays }, (_, index) => ({
    day: index * 2 + 1 > 6 ? index + 1 : index * 2 + 1,
    description: "Conversational pace, nose-breathing effort",
    durationMinutes: Math.max(5, base),
    kind: "easy" as const,
    sport: "run" as const,
  }));

  return long > 0
    ? [
        ...easy,
        {
          day: 7,
          description: "Long run, keep it relaxed",
          durationMinutes: long,
          kind: "long" as const,
          sport: "run" as const,
        },
      ]
    : easy;
};

export const templateDraft = (
  goal: TrainingGoal,
  baselineMinutes: number
): PlanDraft => {
  let peak = baselineMinutes;
  const weeks: PlanWeek[] = [];

  for (let week = 1; week <= goal.weeks; week += 1) {
    const deload = week % DELOAD_EVERY === 0;

    const minutes = Math.floor(
      deload ? peak * DELOAD_RATIO : peak * (1 + WEEKLY_GROWTH)
    );

    weeks.push({
      focus: deload ? "Recovery week" : "Build aerobic volume",
      sessions: sessionsFor(minutes, goal.daysPerWeek),
      week,
    });
    peak = Math.max(peak, minutes);
  }

  return {
    rationale: `Template plan from a ${baselineMinutes}-minute weekly baseline. Development coach only; the real coach replaces it.`,
    weeks,
  };
};

export const devCoachLayer = Layer.succeed(
  Coach,
  Coach.of({
    draft: ({ baselineMinutes, goal }) =>
      Effect.succeed(templateDraft(goal, baselineMinutes)),
  })
);
