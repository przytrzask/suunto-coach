import { describe, expect, it } from "@effect/vitest";
import { RuntimeContext } from "alchemy";
import { Effect, Layer, Schema } from "effect";
import * as Digest from "effect/crypto/Digest";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import {
  Auth,
  EmailThrottle,
  RecordingMailer,
  SignInConfig,
} from "../src/index.js";

const ORIGIN = "http://auth.test";

const VERIFY_URL = `${ORIGIN}/auth/magic-link/verify`;

const EMAIL_LIMIT = 3;

const authLayer = Auth.memoryLayer(
  "local-test-secret-with-enough-entropy"
).pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      RecordingMailer.layer,
      EmailThrottle.memoryLayer(EMAIL_LIMIT, 60),
      SignInConfig.configLayer({
        emailLimit: EMAIL_LIMIT,
        linkMinutes: 15,
        sessionDays: 30,
      }),
      Digest.layerWebCrypto
    )
  ),
  Layer.provideMerge(RuntimeContext.phantom)
);

const send = (request: Request) =>
  Effect.gen(function* sendToAuth() {
    const auth = yield* Auth;

    const response = yield* auth.fetch.pipe(
      Effect.provideService(
        HttpServerRequest.HttpServerRequest,
        HttpServerRequest.fromWeb(request)
      )
    );

    return HttpServerResponse.toWeb(response);
  });

const requestLink = (email: string, ip: string) =>
  send(
    new Request(`${ORIGIN}/auth/sign-in/magic-link`, {
      body: JSON.stringify({ email, metadata: { verifyUrl: VERIFY_URL } }),
      headers: {
        "cf-connecting-ip": ip,
        "content-type": "application/json",
        origin: ORIGIN,
      },
      method: "POST",
    })
  );

const cookieFrom = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");

describe("magic link sign-in", () => {
  it.effect(
    "mails a single-use link that signs the person in with a session",
    () =>
      Effect.gen(function* testMagicLink() {
        const requested = yield* requestLink(
          "Runner@Example.com",
          "203.0.113.1"
        );

        expect(requested.status).toBe(200);

        const [mail] = yield* (yield* RecordingMailer).sent;

        expect(mail?.to).toBe("runner@example.com");
        expect(mail?.expiresInMinutes).toBe(15);
        expect(mail?.link.startsWith(`${VERIFY_URL}?token=`)).toBe(true);

        const link = mail?.link ?? "";

        const verified = yield* send(new Request(link));

        expect(verified.status).toBe(200);

        const session = yield* (yield* Auth).getSession(
          new Headers({ cookie: cookieFrom(verified) })
        );

        expect(session?.user.email).toBe("runner@example.com");

        const reused = yield* send(new Request(link));

        expect(reused.status).toBe(302);
        expect(reused.headers.get("location")).toContain("INVALID_TOKEN");
      }).pipe(Effect.provide(authLayer))
  );

  it.effect("refuses password sign-up", () =>
    Effect.gen(function* testNoPasswords() {
      const response = yield* send(
        new Request(`${ORIGIN}/auth/sign-up/email`, {
          body: JSON.stringify({
            email: "runner@example.com",
            name: "Runner",
            password: "password1234",
          }),
          headers: { "content-type": "application/json", origin: ORIGIN },
          method: "POST",
        })
      );

      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(cookieFrom(response)).toBe("");
    }).pipe(Effect.provide(authLayer))
  );

  it.effect.prop(
    "mails at most the per-email limit of links in one minute, whatever the IP",
    {
      requests: Schema.Int.check(Schema.isBetween({ maximum: 8, minimum: 1 })),
    },
    ({ requests }) =>
      Effect.gen(function* testEmailThrottle() {
        const statuses: number[] = [];

        for (let index = 0; index < requests; index += 1) {
          const response = yield* requestLink(
            "runner@example.com",
            `198.51.100.${index + 1}`
          );

          statuses.push(response.status);
        }

        const sent = yield* (yield* RecordingMailer).sent;

        expect(sent).toHaveLength(Math.min(requests, EMAIL_LIMIT));
        expect(statuses.filter((status) => status === 429)).toHaveLength(
          Math.max(0, requests - EMAIL_LIMIT)
        );
      }).pipe(Effect.provide(authLayer)),
    { arbitrary: { runs: 20 } }
  );
});
