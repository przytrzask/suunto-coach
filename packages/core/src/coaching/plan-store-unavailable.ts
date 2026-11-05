import { Schema } from "effect";

export class PlanStoreUnavailable extends Schema.TaggedError<
  PlanStoreUnavailable,
  { readonly brand: unique symbol }
>()("PlanStoreUnavailable", { cause: Schema.Defect() }) {
  override readonly message =
    "Plans could not be read or saved. Try again in a moment.";
}
