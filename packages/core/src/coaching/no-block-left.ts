import { Schema } from "effect";

import { PlanIdSchema } from "./training.js";

export class NoBlockLeft extends Schema.TaggedError<
  NoBlockLeft,
  { readonly brand: unique symbol }
>()("NoBlockLeft", { planId: PlanIdSchema }) {
  override get message(): string {
    return `Every week of plan ${this.planId} is already detailed. Set a new goal to keep planning.`;
  }
}
