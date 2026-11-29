import { Schema } from "effect";

import { SessionIdSchema } from "./training.js";

export const SessionStateSchema = Schema.Literals([
  "done",
  "missed",
  "upcoming",
]);

export type SessionState = typeof SessionStateSchema.Type;

export const SessionProgressSchema = Schema.Struct({
  sessionId: SessionIdSchema,
  state: SessionStateSchema,
});

export type SessionProgress = typeof SessionProgressSchema.Type;

export const PlanProgressSchema = Schema.Struct({
  done: Schema.Int,
  due: Schema.Int,
  sessions: Schema.Array(SessionProgressSchema),
});

export type PlanProgress = typeof PlanProgressSchema.Type;
