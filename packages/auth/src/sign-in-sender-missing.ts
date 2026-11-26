import { Schema } from "effect";

export class SignInSenderMissing extends Schema.TaggedError<
  SignInSenderMissing,
  { readonly brand: unique symbol }
>()("SignInSenderMissing", {}) {
  override readonly message =
    "SIGN_IN_SENDER or SIGN_IN_EMAIL_DOMAIN is not set. Sign-in links need a sender on the Cloudflare Email sending subdomain. Fix: set both, and SIGN_IN_EMAIL_ZONE_ID for the Stack, in `.env.local` and run `pnpm env:check`; see `skills/ship/references/project.md`.";
}
