import { NodeServices } from "@effect/platform-node";
import { SuuntoLink, TrainingHistory } from "@rat-stack/core";
import type { TrainingHistoryData } from "@rat-stack/core/contracts";
import { TrainingHistorySchema } from "@rat-stack/core/contracts";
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
} from "effect";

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

export const devSuuntoLinkLayer = Layer.effect(
  SuuntoLink,
  Effect.gen(function* makeDevSuuntoLink() {
    const { connected } = yield* DevSuunto;

    return SuuntoLink.of({
      begin: (_athlete, callbackUrl) =>
        Effect.sync(() => {
          const callback = new URL(callbackUrl);

          callback.searchParams.set("code", "development");
          callback.searchParams.set("state", "development");

          return callback.toString();
        }),
      complete: () => Ref.set(connected, true),
      disconnect: () => Ref.set(connected, false),
    });
  })
);
