import { Schema } from "effect";

export class TrainingHistoryUnavailable extends Schema.TaggedError<
  TrainingHistoryUnavailable,
  { readonly brand: unique symbol }
>()("TrainingHistoryUnavailable", {
  cause: Schema.Defect(),
  phase: Schema.Literals(["connect", "call", "decode"]),
}) {
  override get message(): string {
    return `Suunto training history failed during ${this.phase}. Try again later; reconnect Suunto if it keeps failing.`;
  }
}
