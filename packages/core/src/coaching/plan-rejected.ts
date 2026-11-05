import { Schema } from "effect";

import { PlanViolationSchema } from "./plan-rules.js";

export class PlanRejected extends Schema.TaggedError<
  PlanRejected,
  { readonly brand: unique symbol }
>()("PlanRejected", {
  attempts: Schema.Int,
  violations: Schema.Array(PlanViolationSchema),
}) {
  override get message(): string {
    return `The coach could not produce a plan that passes the safety rules after ${this.attempts} attempts. Loosen the goal or add more training days.`;
  }
}
