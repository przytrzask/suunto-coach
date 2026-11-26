import { Schema } from "effect";

export class SignInThrottled extends Schema.TaggedError<
  SignInThrottled,
  { readonly brand: unique symbol }
>()("SignInThrottled", {}) {
  override readonly message =
    "Too many sign-in links were asked for. Wait a minute, then ask again.";
}
