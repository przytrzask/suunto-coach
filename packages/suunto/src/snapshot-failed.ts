import { Schema } from "effect";

export class SnapshotFailed extends Schema.TaggedError<
  SnapshotFailed,
  { readonly brand: unique symbol }
>()("SnapshotFailed", {
  cause: Schema.Defect(),
  message: Schema.String,
}) {}
