import { Schema } from "effect";

export class EmailThrottled extends Schema.TaggedError<
  EmailThrottled,
  { readonly brand: unique symbol }
>()("EmailThrottled", {}) {}
