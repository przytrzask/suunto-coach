import { Schema } from "effect";

export class SignInLinkInvalid extends Schema.TaggedError<
  SignInLinkInvalid,
  { readonly brand: unique symbol }
>()("SignInLinkInvalid", {}) {
  override readonly message =
    "That sign-in link has expired or was already used. Ask for a new one.";
}
