import { Schema } from "effect";

import { PlanIdSchema } from "./training.js";

export class UnknownPlan extends Schema.TaggedError<
  UnknownPlan,
  { readonly brand: unique symbol }
>()("UnknownPlan", { planId: PlanIdSchema }) {
  override get message(): string {
    return `No plan ${this.planId} exists for this athlete. List plans to find a valid id.`;
  }
}
