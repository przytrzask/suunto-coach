import { Schema } from "effect";

export class SuuntoNotConnected extends Schema.TaggedError<
  SuuntoNotConnected,
  { readonly brand: unique symbol }
>()("SuuntoNotConnected", {}) {
  override readonly message =
    "No Suunto account is connected. Connect Suunto, then request the plan again.";
}
