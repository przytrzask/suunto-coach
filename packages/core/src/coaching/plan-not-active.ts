import { Schema } from "effect";

import { PlanIdSchema } from "./training.js";

export class PlanNotActive extends Schema.TaggedError<
  PlanNotActive,
  { readonly brand: unique symbol }
>()("PlanNotActive", { planId: PlanIdSchema }) {
  override get message(): string {
    return `Plan ${this.planId} is a draft. Start it first; only the active plan gets new blocks.`;
  }
}
