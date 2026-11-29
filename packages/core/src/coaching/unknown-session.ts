import { Schema } from "effect";

import { PlanIdSchema, SessionIdSchema } from "./training.js";

export class UnknownSession extends Schema.TaggedError<
  UnknownSession,
  { readonly brand: unique symbol }
>()("UnknownSession", { planId: PlanIdSchema, sessionId: SessionIdSchema }) {
  override get message(): string {
    return `Plan ${this.planId} has no detailed session ${this.sessionId}. Read the plan to find a valid session id.`;
  }
}
