import { Schema } from "effect";

export class SuuntoVaultUnavailable extends Schema.TaggedError<
  SuuntoVaultUnavailable,
  { readonly brand: unique symbol }
>()("SuuntoVaultUnavailable", {
  cause: Schema.Defect(),
  operation: Schema.String,
}) {
  override get message(): string {
    return `The Suunto connection store failed during ${this.operation}. Try again; check the D1 binding if it repeats.`;
  }
}
