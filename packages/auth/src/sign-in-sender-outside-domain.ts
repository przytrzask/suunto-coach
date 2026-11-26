import { Schema } from "effect";

export class SignInSenderOutsideDomain extends Schema.TaggedError<
  SignInSenderOutsideDomain,
  { readonly brand: unique symbol }
>()("SignInSenderOutsideDomain", {
  sender: Schema.String,
  sendingDomain: Schema.String,
}) {
  override get message(): string {
    return `SIGN_IN_SENDER ${this.sender} is not on SIGN_IN_EMAIL_DOMAIN ${this.sendingDomain}. Cloudflare Email only sends from addresses on the registered sending subdomain. Fix: set \`SIGN_IN_SENDER\` in \`.env.local\` to an address ending in \`@${this.sendingDomain}\`.`;
  }
}
