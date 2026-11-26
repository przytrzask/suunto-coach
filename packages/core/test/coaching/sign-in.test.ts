import { describe, expect, it } from "@effect/vitest";
import { Context, Effect, Layer, Option, Redacted, Ref, Schema } from "effect";

import {
  AccountStatusSchema,
  EmailSchema,
} from "../../src/coaching/account.js";
import type { Email } from "../../src/coaching/account.js";
import { SignInThrottled } from "../../src/coaching/errors.js";
import {
  CurrentAccount,
  SessionCookieJar,
  SignIn,
  SignInCaller,
} from "../../src/coaching/ports.js";
import {
  accountStatus,
  completeSignIn,
  requestSignInLink,
  signOut,
} from "../../src/coaching/sign-in-capabilities.js";
import { AthleteIdSchema } from "../../src/coaching/training.js";
import {
  completeSignInContract,
  signOutContract,
} from "../../src/contracts.js";

const email = Schema.decodeSync(EmailSchema);

const athleteOne = Schema.decodeSync(AthleteIdSchema)("athlete-1");

const caller = Layer.succeed(SignInCaller, {
  headers: new Headers(),
  origin: "https://coach.test",
});

interface Requested {
  readonly email: Email;
  readonly verifyUrl: string;
}

class RecordedLinks extends Context.Service<
  RecordedLinks,
  Effect.Effect<readonly Requested[]>
>()("test/RecordedLinks") {}

const SESSION_COOKIE =
  "better-auth.session_token=secret; Path=/; HttpOnly; SameSite=Lax";

const CLEARED_COOKIE = "better-auth.session_token=; Max-Age=0; Path=/";

const unused = () => Effect.die("not used in this test");

const signInRecording = (throttled: boolean) =>
  Layer.unwrap(
    Effect.gen(function* makeRecordingSignIn() {
      const requested = yield* Ref.make<readonly Requested[]>([]);

      return Layer.mergeAll(
        Layer.succeed(
          SignIn,
          SignIn.of({
            complete: unused,
            requestLink: (address, verifyUrl) =>
              throttled
                ? Effect.fail(new SignInThrottled())
                : Ref.update(requested, (all) => [
                    ...all,
                    { email: address, verifyUrl },
                  ]).pipe(Effect.as({ expiresInMinutes: 15 })),
            session: unused,
            signOut: unused,
          })
        ),
        Layer.succeed(RecordedLinks, Ref.get(requested))
      );
    })
  );

const Text = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(12));

const alphanumeric = (text: string) => text.replaceAll(/[^a-z0-9]/giu, "a");

describe("email address", () => {
  it.prop(
    "ignores case and surrounding spaces",
    {
      domain: Text,
      left: Schema.Int.check(Schema.isBetween({ maximum: 3, minimum: 0 })),
      local: Text,
    },
    ({ domain: anyDomain, left, local: anyLocal }) => {
      const domain = alphanumeric(anyDomain);
      const local = alphanumeric(anyLocal);

      const written = `${" ".repeat(left)}${local}@${domain.toUpperCase()}.Example ${" ".repeat(left)}`;

      expect(email(written)).toBe(`${local}@${domain}.example`.toLowerCase());
    }
  );

  it.prop(
    "rejects text without exactly one at sign before a dotted domain",
    { text: Text },
    ({ text }) => {
      expect(
        Option.isSome(Schema.decodeOption(EmailSchema)(alphanumeric(text)))
      ).toBe(false);
    }
  );
});

describe("sign-in capabilities", () => {
  it.effect("asks for a link that returns to this site's verify path", () =>
    Effect.gen(function* testRequestLink() {
      const reply = yield* requestSignInLink.handler({
        email: email("runner@example.com"),
      });

      expect(reply).toStrictEqual({ expiresInMinutes: 15, sent: true });

      expect(yield* yield* RecordedLinks).toStrictEqual([
        {
          email: "runner@example.com",
          verifyUrl: "https://coach.test/auth/verify",
        },
      ]);
    }).pipe(Effect.provide(Layer.mergeAll(signInRecording(false), caller)))
  );

  it.effect("keeps the throttle failure for the caller", () =>
    Effect.gen(function* testThrottled() {
      const failure = yield* Effect.flip(
        requestSignInLink.handler({ email: email("runner@example.com") })
      );

      expect(failure).toBeInstanceOf(SignInThrottled);
    }).pipe(Effect.provide(Layer.mergeAll(signInRecording(true), caller)))
  );

  it.effect("reports the current account, or signed out without one", () =>
    Effect.gen(function* testAccountStatus() {
      const signedOut = yield* accountStatus
        .handler({})
        .pipe(Effect.provideService(CurrentAccount, Option.none()));

      expect(signedOut).toStrictEqual(
        AccountStatusSchema.cases.SignedOut.make({})
      );

      const signedIn = yield* accountStatus.handler({}).pipe(
        Effect.provideService(
          CurrentAccount,
          Option.some({
            athlete: athleteOne,
            email: email("runner@example.com"),
          })
        )
      );

      expect(signedIn).toStrictEqual(
        AccountStatusSchema.cases.SignedIn.make({
          email: email("runner@example.com"),
        })
      );
    })
  );

  it.effect(
    "hands session cookies to the request's jar, never to the capability's output",
    () =>
      Effect.gen(function* testCookiesStayOutOfContracts() {
        const jar = yield* Ref.make<readonly string[]>([]);

        const cookieJar = Layer.succeed(SessionCookieJar, {
          set: ({ cookies }) => Ref.set(jar, cookies.map(Redacted.value)),
        });

        const issuing = Layer.succeed(
          SignIn,
          SignIn.of({
            complete: () =>
              Effect.succeed({ cookies: [Redacted.make(SESSION_COOKIE)] }),
            requestLink: unused,
            session: unused,
            signOut: () =>
              Effect.succeed({ cookies: [Redacted.make(CLEARED_COOKIE)] }),
          })
        );

        const services = Layer.mergeAll(cookieJar, issuing, caller);

        const signedIn = yield* completeSignIn
          .handler({ token: "token" })
          .pipe(Effect.provide(services));

        expect(yield* Ref.get(jar)).toStrictEqual([SESSION_COOKIE]);

        const signedOut = yield* signOut
          .handler({})
          .pipe(Effect.provide(services));

        expect(yield* Ref.get(jar)).toStrictEqual([CLEARED_COOKIE]);

        const wire = JSON.stringify([
          yield* Schema.encodeEffect(completeSignInContract.output)(signedIn),
          yield* Schema.encodeEffect(signOutContract.output)(signedOut),
        ]);

        expect(wire).toBe('[{"signedIn":true},{"signedIn":false}]');
      })
  );
});
