import { NodeServices } from "@effect/platform-node";
import { Coach, TrainingHistory } from "@rat-stack/core";
import type {
  PlanDraft,
  PlanPhase,
  PlanWeek,
  TrainingGoal,
  TrainingHistoryData,
} from "@rat-stack/core/contracts";
import {
  TrainingHistorySchema,
  detailedWeekCount,
} from "@rat-stack/core/contracts";
import {
  Context,
  DateTime,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Ref,
  Schema,
  Stream,
} from "effect";
import * as AiError from "effect/ai/AiError";
import * as LanguageModel from "effect/ai/LanguageModel";

import { DevSnapshotUnreadable } from "./dev-snapshot-unreadable.js";

const SNAPSHOT = new URL(
  "../../../../.dev-data/suunto-history.json",
  import.meta.url
);

const loadSnapshot = Effect.gen(function* loadSnapshot() {
  const fs = yield* FileSystem.FileSystem;
  const file = yield* (yield* Path.Path).fromFileUrl(SNAPSHOT);

  if (!(yield* fs.exists(file))) {
    return Option.none<TrainingHistoryData>();
  }

  const history = yield* fs
    .readFileString(file)
    .pipe(
      Effect.flatMap(
        Schema.decodeEffect(Schema.fromJsonString(TrainingHistorySchema))
      )
    );

  yield* Effect.logInfo("Dev backend serves the Suunto history snapshot").pipe(
    Effect.annotateLogs({ file, workouts: history.workouts.length })
  );

  return Option.some(history);
}).pipe(
  Effect.mapError(
    (cause) =>
      new DevSnapshotUnreadable({
        cause,
        file: ".dev-data/suunto-history.json",
      })
  ),
  Effect.orDie
);

export class DevSuunto extends Context.Service<
  DevSuunto,
  {
    readonly connected: Ref.Ref<boolean>;
    readonly snapshot: Option.Option<TrainingHistoryData>;
  }
>()("@rat-stack/web/DevSuunto", {
  make: Effect.gen(function* makeDevSuunto() {
    const snapshot = yield* loadSnapshot;
    const connected = yield* Ref.make(Option.isSome(snapshot));

    return { connected, snapshot };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make).pipe(
    Layer.provide(NodeServices.layer)
  );
}

const DEV_RUN_MINUTES = 45;

const DEV_RUNS_PER_WEEK = 3;

const fakeHistory = (window: { readonly from: string; readonly to: string }) =>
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
  });

export const devTrainingHistoryLayer = Layer.effect(
  TrainingHistory,
  Effect.gen(function* makeDevTrainingHistory() {
    const { connected, snapshot } = yield* DevSuunto;

    return TrainingHistory.of({
      connected: () => Ref.get(connected),
      recent: (_athlete, window) =>
        Option.match(snapshot, {
          onNone: () => fakeHistory(window),
          onSome: (history) =>
            Effect.succeed({
              from: window.from,
              to: window.to,
              workouts: history.workouts.filter(
                (workout) =>
                  workout.startedOn >= window.from &&
                  workout.startedOn < window.to
              ),
            }),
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

const PHASE_WEEKS = 4;

const MAX_TEMPLATE_PHASES = 8;

const templatePhases = (
  goal: TrainingGoal,
  baselineMinutes: number
): readonly PlanPhase[] => {
  const count = Math.min(
    MAX_TEMPLATE_PHASES,
    Math.ceil(goal.weeks / PHASE_WEEKS)
  );

  const size = Math.ceil(goal.weeks / count);

  return Array.from({ length: count }, (_, index) => {
    const fromWeek = index * size + 1;
    const toWeek = Math.min(goal.weeks, fromWeek + size - 1);

    const high = Math.floor(baselineMinutes * (1 + WEEKLY_GROWTH) ** toWeek);

    return {
      focus: "Build aerobic volume with a lighter last week",
      fromWeek,
      name: `Block ${index + 1}`,
      toWeek,
      weeklyMinutes: { high, low: Math.floor(high * DELOAD_RATIO) },
    };
  }).filter((phase) => phase.fromWeek <= goal.weeks);
};

export const templateDraft = (
  goal: TrainingGoal,
  baselineMinutes: number
): PlanDraft => {
  let peak = baselineMinutes;
  const weeks: PlanWeek[] = [];

  for (let week = 1; week <= detailedWeekCount(goal); week += 1) {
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
    phases: templatePhases(goal, baselineMinutes),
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

const missingKey = AiError.make({
  method: "generateText",
  module: "LanguageModel",
  reason: new AiError.AuthenticationError({
    description:
      "ANTHROPIC_API_KEY is not set. The coach chat calls Claude in dev. Fix: add `ANTHROPIC_API_KEY` to `.env.local` and run `pnpm env:check`.",
    kind: "MissingKey",
  }),
});

export const devChatModelWithoutKeyLayer = Layer.effect(
  LanguageModel.LanguageModel,
  LanguageModel.make({
    generateText: () => Effect.fail(missingKey),
    streamText: () => Stream.fail(missingKey),
  })
);
