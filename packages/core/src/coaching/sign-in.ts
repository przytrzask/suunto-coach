import type { Effect, Option } from "effect";
import { Context } from "effect";

import type { Account, Email, SessionCookies } from "./account.js";
import type { Caller } from "./sign-in-caller.js";
import type { SignInLinkInvalid } from "./sign-in-link-invalid.js";
import type { SignInThrottled } from "./sign-in-throttled.js";
import type { SignInUnavailable } from "./sign-in-unavailable.js";

export class SignIn extends Context.Service<
  SignIn,
  {
    readonly complete: (
      token: string,
      caller: Caller
    ) => Effect.Effect<
      SessionCookies,
      SignInLinkInvalid | SignInThrottled | SignInUnavailable
    >;
    readonly requestLink: (
      email: Email,
      verifyUrl: string,
      caller: Caller
    ) => Effect.Effect<
      { readonly expiresInMinutes: number },
      SignInThrottled | SignInUnavailable
    >;
    readonly session: (
      caller: Caller
    ) => Effect.Effect<Option.Option<Account>, SignInUnavailable>;
    readonly signOut: (
      caller: Caller
    ) => Effect.Effect<SessionCookies, SignInUnavailable>;
  }
>()("@rat-stack/core/SignIn") {}
