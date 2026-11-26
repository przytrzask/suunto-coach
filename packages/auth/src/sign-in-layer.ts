import { SignIn } from "@rat-stack/core";
import type { Caller } from "@rat-stack/core";
import {
  AccountSchema,
  SignInLinkInvalid,
  SignInThrottled,
  SignInUnavailable,
} from "@rat-stack/core/contracts";
import type { Email } from "@rat-stack/core/contracts";
import * as RuntimeContext from "alchemy/RuntimeContext";
import { Effect, Layer, Option, Redacted, Schema } from "effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import { Auth } from "./auth.js";
import { SignInConfig } from "./sign-in-config.js";

const TOO_MANY_REQUESTS = 429;

const OK = 200;

const REDIRECT = 302;

const SERVER_ERROR = 500;

const FORWARDED_HEADERS = ["cf-connecting-ip", "cookie", "user-agent"];

const decodeAccount = Schema.decodeUnknownEffect(AccountSchema);

const forwardedFrom = (caller: Caller, extra: Record<string, string>) => {
  const headers = new Headers(extra);

  for (const name of FORWARDED_HEADERS) {
    const value = caller.headers.get(name);

    if (value !== null) {
      headers.set(name, value);
    }
  }

  headers.set("origin", caller.headers.get("origin") ?? caller.origin);

  return headers;
};

const cookiesOf = (response: Response) => ({
  cookies: response.headers
    .getSetCookie()
    .map((cookie) => Redacted.make(cookie)),
});

const unavailable = (operation: string) => (cause: unknown) =>
  new SignInUnavailable({ cause, operation });

export const signInLayer = Layer.effect(
  SignIn,
  Effect.gen(function* makeSignIn() {
    const auth = yield* Auth;
    const { linkMinutes } = yield* SignInConfig;

    const send = (operation: string, request: Request) =>
      auth.fetch.pipe(
        Effect.provideService(
          HttpServerRequest.HttpServerRequest,
          HttpServerRequest.fromWeb(request)
        ),
        Effect.map(HttpServerResponse.toWeb),
        Effect.scoped,
        Effect.provide(RuntimeContext.RuntimeContext.phantom),
        Effect.catchCause((cause) => Effect.fail(unavailable(operation)(cause)))
      );

    const requestLink = Effect.fnUntraced(function* requestLink(
      email: Email,
      verifyUrl: string,
      caller: Caller
    ) {
      const response = yield* send(
        "requestLink",
        new Request(new URL("/auth/sign-in/magic-link", caller.origin), {
          body: JSON.stringify({ email, metadata: { verifyUrl } }),
          headers: forwardedFrom(caller, {
            "content-type": "application/json",
          }),
          method: "POST",
        })
      );

      if (response.status === TOO_MANY_REQUESTS) {
        return yield* new SignInThrottled();
      }

      return yield* response.status === OK
        ? Effect.succeed({ expiresInMinutes: linkMinutes })
        : Effect.fail(
            unavailable("requestLink")(`better-auth replied ${response.status}`)
          );
    });

    const complete = Effect.fnUntraced(function* complete(
      token: string,
      caller: Caller
    ) {
      const verify = new URL("/auth/magic-link/verify", caller.origin);

      verify.searchParams.set("token", token);

      const response = yield* send(
        "complete",
        new Request(verify, { headers: forwardedFrom(caller, {}) })
      );

      if (response.status === TOO_MANY_REQUESTS) {
        return yield* new SignInThrottled();
      }

      if (response.status === REDIRECT) {
        return yield* new SignInLinkInvalid();
      }

      if (response.status !== OK) {
        return yield* unavailable("complete")(
          `better-auth replied ${response.status}`
        );
      }

      return cookiesOf(response);
    });

    const signOut = Effect.fnUntraced(function* signOut(caller: Caller) {
      const response = yield* send(
        "signOut",
        new Request(new URL("/auth/sign-out", caller.origin), {
          body: "{}",
          headers: forwardedFrom(caller, {
            "content-type": "application/json",
          }),
          method: "POST",
        })
      );

      if (response.status >= SERVER_ERROR) {
        return yield* unavailable("signOut")(
          `better-auth replied ${response.status}`
        );
      }

      return cookiesOf(response);
    });

    const session = Effect.fnUntraced(
      function* session(caller: Caller) {
        const found = yield* auth
          .getSession(caller.headers)
          .pipe(
            Effect.scoped,
            Effect.provide(RuntimeContext.RuntimeContext.phantom)
          );

        if (found === null) {
          return Option.none();
        }

        const account = yield* decodeAccount({
          athlete: found.user.id,
          email: found.user.email,
        });

        return Option.some(account);
      },
      Effect.mapError(unavailable("session"))
    );

    return SignIn.of({ complete, requestLink, session, signOut });
  })
);
