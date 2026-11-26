import { Context } from "effect";
import type { Effect } from "effect";

import type { MailerUnavailable } from "./mailer-unavailable.js";

export { MailerUnavailable } from "./mailer-unavailable.js";

export interface SignInMail {
  readonly expiresInMinutes: number;
  readonly link: string;
  readonly to: string;
}

export class Mailer extends Context.Service<
  Mailer,
  {
    readonly sendSignInLink: (
      mail: SignInMail
    ) => Effect.Effect<void, MailerUnavailable>;
  }
>()("@rat-stack/auth/Mailer") {}
