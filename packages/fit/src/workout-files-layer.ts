import { WorkoutFiles } from "@rat-stack/core";
import { Effect, Layer } from "effect";

import { safeFileName } from "./ascii-text.js";
import { encodeWorkout, workoutFileName } from "./fit-workout.js";
import { storedZip, uniqueNames } from "./stored-zip.js";

export const workoutFilesLayer = Layer.succeed(
  WorkoutFiles,
  WorkoutFiles.of({
    bundle: (files, name) =>
      Effect.sync(() => ({
        bytes: storedZip(
          uniqueNames(
            files.map((file) => ({ bytes: file.bytes, name: file.fileName }))
          )
        ),
        fileName: `${safeFileName(name, "plan")}.zip`,
      })),
    session: (session) =>
      Effect.sync(() => ({
        bytes: encodeWorkout(session),
        fileName: workoutFileName(session),
      })),
  })
);
