import { Schema } from "effect";

export class DevSnapshotUnreadable extends Schema.TaggedError<
  DevSnapshotUnreadable,
  { readonly brand: unique symbol }
>()("DevSnapshotUnreadable", { cause: Schema.Defect(), file: Schema.String }) {
  override get message(): string {
    return `${this.file} is unreadable or not a training history. Fix: rerun \`pnpm suunto:snapshot\`, or delete the file to use the fake history.`;
  }
}
