import { Schema } from "effect";

import { PlanIdSchema } from "./training.js";

export class PlanNotReady extends Schema.TaggedError<
  PlanNotReady,
  { readonly brand: unique symbol }
>()("PlanNotReady", {
  planId: PlanIdSchema,
  status: Schema.Literals(["Pending", "Failed"]),
}) {
  override get message(): string {
    return this.status === "Pending"
      ? `Plan ${this.planId} is still being drafted. Wait until it is ready, then download it.`
      : `Plan ${this.planId} failed to draft, so it has no sessions. Request a new plan.`;
  }
}
