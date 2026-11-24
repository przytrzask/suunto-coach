import { Schema } from "effect";

export class CoachUnavailable extends Schema.TaggedError<
  CoachUnavailable,
  { readonly brand: unique symbol }
>()("CoachUnavailable", {
  cause: Schema.Defect(),
  phase: Schema.Literals(["request", "status", "decode", "timeout"]),
}) {
  override get message(): string {
    return `The coach model failed during ${this.phase}. Try again later.`;
  }
}
