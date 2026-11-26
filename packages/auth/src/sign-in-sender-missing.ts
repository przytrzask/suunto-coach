import { Schema } from "effect";

export class SignInSenderMissing extends Schema.TaggedError<
  SignInSenderMissing,
  { readonly brand: unique symbol }
>()("SignInSenderMissing", {}) {
  override readonly message =
    "SIGN_IN_SENDER, SIGN_IN_EMAIL_DOMAIN, or SIGN_IN_EMAIL_ZONE_ID is not set. Sign-in links need a sender on a Cloudflare Email sending subdomain of a Cloudflare zone. Fix: set all three in `.env.local` and run `pnpm env:check`; see `skills/ship/references/project.md`.";
}
