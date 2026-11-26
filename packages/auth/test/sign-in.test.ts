import { describe, expect, it } from "@effect/vitest";
import { SignIn } from "@rat-stack/core";
import type { Caller } from "@rat-stack/core";
import {
  EmailSchema,
  SignInLinkInvalid,
  SessionCookiesSchema,
} from "@rat-stack/core/contracts";
import type { SessionCookies } from "@rat-stack/core/contracts";
import { RuntimeContext } from "alchemy";
import { Effect, Layer, Option, Redacted, Schema } from "effect";
import * as Digest from "effect/crypto/Digest";

import {
  Auth,
  EmailThrottle,
  RecordingMailer,
  SignInConfig,
  signInLayer,
} from "../src/index.js";

const ORIGIN = "https://coach.test";

const VERIFY_URL = `${ORIGIN}/auth/verify`;

const email = Schema.decodeSync(EmailSchema);

const layer = signInLayer.pipe(
  Layer.provideMerge(Auth.memoryLayer("local-test-secret-with-enough-entropy")),
  Layer.provideMerge(
    Layer.mergeAll(
      RecordingMailer.layer,
      EmailThrottle.memoryLayer(3, 60),
      SignInConfig.configLayer({
        emailLimit: 3,
        linkMinutes: 15,
        sessionDays: 30,
      }),
      Digest.layerWebCrypto
    )
  ),
  Layer.provideMerge(RuntimeContext.phantom)
);

const callerWith = (cookies?: SessionCookies): Caller => ({
  headers: new Headers({
    "cf-connecting-ip": "203.0.113.9",
    cookie: (cookies?.cookies ?? [])
      .map((cookie) => Redacted.value(cookie).split(";")[0])
      .join("; "),
    origin: ORIGIN,
  }),
  origin: ORIGIN,
});

const signedOut = callerWith();

const lastToken = Effect.gen(function* readLastToken() {
  const sent = yield* (yield* RecordingMailer).sent;
  const link = new URL(sent.at(-1)?.link ?? VERIFY_URL);

  expect(`${link.origin}${link.pathname}`).toBe(VERIFY_URL);

  return link.searchParams.get("token") ?? "";
});

const signInAs = (address: string) =>
  Effect.gen(function* signInAsAddress() {
    const signIn = yield* SignIn;

    yield* signIn.requestLink(email(address), VERIFY_URL, signedOut);

    const token = yield* lastToken;

    return { cookies: yield* signIn.complete(token, signedOut), token };
  });

describe("better-auth sign-in", () => {
  it.effect(
    "signs in by emailed link, keeps the athlete per email, and signs out",
    () =>
      Effect.gen(function* testSignIn() {
        const signIn = yield* SignIn;

        const first = yield* signInAs("runner@example.com");

        expect(Schema.is(SessionCookiesSchema)(first.cookies)).toBe(true);

        const account = yield* signIn.session(callerWith(first.cookies));

        expect(
          account.pipe(Option.map(({ email: address }) => address))
        ).toStrictEqual(Option.some("runner@example.com"));

        const reused = yield* Effect.flip(
          signIn.complete(first.token, signedOut)
        );

        expect(reused).toBeInstanceOf(SignInLinkInvalid);

        const again = yield* signInAs("runner@example.com");
        const other = yield* signInAs("swimmer@example.com");

        const athleteOf = (cookies: SessionCookies) =>
          signIn
            .session(callerWith(cookies))
            .pipe(Effect.map(Option.map(({ athlete }) => athlete)));

        expect(yield* athleteOf(again.cookies)).toStrictEqual(
          account.pipe(Option.map(({ athlete }) => athlete))
        );
        expect(yield* athleteOf(other.cookies)).not.toStrictEqual(
          yield* athleteOf(first.cookies)
        );

        yield* signIn.signOut(callerWith(first.cookies));

        expect(yield* signIn.session(callerWith(first.cookies))).toStrictEqual(
          Option.none()
        );
        expect(yield* signIn.session(signedOut)).toStrictEqual(Option.none());
      }).pipe(Effect.provide(layer))
  );
});
