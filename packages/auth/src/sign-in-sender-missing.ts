import { Schema } from "effect";

export class SignInSenderMissing extends Schema.TaggedError<
  SignInSenderMissing,
  { readonly brand: unique symbol }
>()("SignInSenderMissing", {}) {
  override readonly message =
    "SIGN_IN_SENDER is not set. Sign-in links need a sender address on a Cloudflare email sending domain. Fix: set `SIGN_IN_SENDER` in `.env.local` and run `pnpm env:check`; see `skills/ship/references/project.md`.";
}
