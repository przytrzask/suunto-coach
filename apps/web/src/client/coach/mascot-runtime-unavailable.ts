import { Schema } from "effect";

export class MascotRuntimeUnavailable extends Schema.TaggedError<
  MascotRuntimeUnavailable,
  { readonly brand: unique symbol }
>()("MascotRuntimeUnavailable", {
  cause: Schema.Defect(),
  message: Schema.String,
}) {}
