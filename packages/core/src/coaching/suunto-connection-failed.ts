import { Schema } from "effect";

export const SuuntoConnectionFailureSchema = Schema.Literals([
  "denied",
  "expired",
  "rejected",
  "unavailable",
]);

export type SuuntoConnectionFailure = typeof SuuntoConnectionFailureSchema.Type;

const advice: Record<SuuntoConnectionFailure, string> = {
  denied:
    "The Suunto sign-in was cancelled. Connect Suunto again and approve access.",
  expired:
    "The Suunto sign-in took too long or was already used. Connect Suunto again.",
  rejected:
    "Suunto refused the connection request. Connect Suunto again; if it repeats, the app's Suunto client needs re-registering.",
  unavailable: "Suunto could not be reached. Try connecting again later.",
};

export class SuuntoConnectionFailed extends Schema.TaggedError<
  SuuntoConnectionFailed,
  { readonly brand: unique symbol }
>()("SuuntoConnectionFailed", {
  cause: Schema.Defect(),
  reason: SuuntoConnectionFailureSchema,
}) {
  override get message(): string {
    return advice[this.reason];
  }
}
