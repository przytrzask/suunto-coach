import { Schema } from "effect";

export class EmailThrottleUnavailable extends Schema.TaggedError<
  EmailThrottleUnavailable,
  { readonly brand: unique symbol }
>()("EmailThrottleUnavailable", {
  cause: Schema.Defect(),
  message: Schema.String,
}) {}
