import type { Effect } from "effect";
import { Context } from "effect";

import type { SessionCookies } from "./account.js";

export class SessionCookieJar extends Context.Service<
  SessionCookieJar,
  { readonly set: (cookies: SessionCookies) => Effect.Effect<void> }
>()("@rat-stack/core/SessionCookieJar") {}
