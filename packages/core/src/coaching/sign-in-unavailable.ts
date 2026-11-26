import { Schema } from "effect";

export class SignInUnavailable extends Schema.TaggedError<
  SignInUnavailable,
  { readonly brand: unique symbol }
>()("SignInUnavailable", {
  cause: Schema.Defect(),
  operation: Schema.String,
}) {
  override readonly message =
    "Sign-in is unavailable right now. Try again in a moment.";
}
