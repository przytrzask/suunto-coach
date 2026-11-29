import type { Effect } from "effect";
import { Context, Schema } from "effect";

import { IsoDateSchema, PlannedSessionSchema } from "./training.js";

export const WorkoutFileSchema = Schema.Struct({
  bytes: Schema.Uint8Array,
  fileName: Schema.NonEmptyString,
});

export type WorkoutFile = typeof WorkoutFileSchema.Type;

export const DatedSessionSchema = Schema.Struct({
  ...PlannedSessionSchema.fields,
  date: IsoDateSchema,
});

export type DatedSession = typeof DatedSessionSchema.Type;

export class WorkoutFiles extends Context.Service<
  WorkoutFiles,
  {
    readonly session: (session: DatedSession) => Effect.Effect<WorkoutFile>;
    readonly bundle: (
      files: readonly WorkoutFile[],
      name: string
    ) => Effect.Effect<WorkoutFile>;
  }
>()("@rat-stack/core/WorkoutFiles") {}
