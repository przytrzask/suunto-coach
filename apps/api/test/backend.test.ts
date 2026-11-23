import { describe, expect, it } from "@effect/vitest";
import { CoachChatConfig, TrainingHistory } from "@rat-stack/core";
import { AthleteIdSchema } from "@rat-stack/core/contracts";
import {
  SuuntoConfig,
  memorySuuntoVaultLayer,
  suuntoLayer,
} from "@rat-stack/suunto";
import { ISSUER, MCP_URL, makeFakeSuunto } from "@rat-stack/suunto/testing";
import { Effect, Layer, Logger, Redacted, Schema } from "effect";
import * as Aead from "effect/crypto/Aead";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Base64Url from "effect/encoding/Base64Url";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import { TestClock } from "effect/testing";

import type { BackendServices } from "../src/backend.js";
import { ATHLETE_COOKIE, handleBackend } from "../src/backend.js";
import { unconfiguredLayer } from "../src/unconfigured.js";

const SITE = "https://coach.test";

const crypto = Layer.mergeAll(Aead.layerWebCrypto, Digest.layerWebCrypto).pipe(
  Layer.provideMerge(SecureRandom.layerWebCrypto)
);

const harness = Effect.gen(function* makeHarness() {
  const fake = yield* makeFakeSuunto.pipe(
    Effect.provide(Digest.layerWebCrypto)
  );

  const services = yield* Effect.context<BackendServices>().pipe(
    Effect.provide(
      Layer.mergeAll(
        suuntoLayer,
        unconfiguredLayer,
        CoachChatConfig.configLayer({
          maxMessages: 50,
          maxSteps: 4,
          turnTimeoutSeconds: 30,
        })
      ).pipe(
        Layer.provide(memorySuuntoVaultLayer),
        Layer.provide(Layer.succeed(HttpClient.HttpClient, fake.client)),
        Layer.provide(
          SuuntoConfig.configLayer({
            clientName: "Suunto Coach test",
            issuer: ISSUER,
            mcpUrl: MCP_URL,
            signInMinutes: 10,
            tokenKey: Redacted.make(Base64Url.encode(new Uint8Array(32))),
          })
        ),
        Layer.provideMerge(crypto),
        Layer.orDie
      )
    )
  );

  const send = (path: string, cookie?: string) =>
    handleBackend(services).pipe(
      Effect.provideService(
        HttpServerRequest.HttpServerRequest,
        HttpServerRequest.fromWeb(
          new Request(`${SITE}${path}`, {
            headers:
              cookie === undefined
                ? {}
                : { cookie: `${ATHLETE_COOKIE}=${cookie}` },
          })
        )
      ),
      Effect.map((response) => HttpServerResponse.toWeb(response))
    );

  const connected = (athlete: string) =>
    Schema.decodeEffect(AthleteIdSchema)(athlete).pipe(
      Effect.flatMap((id) =>
        TrainingHistory.use((history) => history.connected(id))
      ),
      Effect.provide(services),
      Effect.orDie
    );

  return { connected, fake, send };
});

const athleteCookie = (response: Response) =>
  /sc_athlete=(?<id>[^;]+)/u.exec(response.headers.get("set-cookie") ?? "")
    ?.groups?.id;

describe("backend Suunto routes", () => {
  it.effect(
    "gives a new browser an athlete cookie and connects that athlete only",
    () =>
      Effect.gen(function* connectFlow() {
        const { connected, fake, send } = yield* harness;

        const start = yield* send("/suunto/connect");
        const athlete = athleteCookie(start);
        const authorizeUrl = start.headers.get("location") ?? "";

        expect(start.status).toBe(302);
        expect(athlete).toBeDefined();
        expect(start.headers.get("set-cookie")).toContain("HttpOnly");
        expect(start.headers.get("set-cookie")).toContain("Secure");
        expect(new URL(authorizeUrl).searchParams.get("redirect_uri")).toBe(
          `${SITE}/suunto/callback`
        );

        const grant = yield* fake.approve(authorizeUrl);
        const query = new URLSearchParams({ ...grant }).toString();

        const stranger = yield* send(`/suunto/callback?${query}`);
        expect(stranger.headers.get("location")).toBe("/?suunto=expired");
        expect(yield* connected(athlete ?? "")).toBe(false);

        const secondGrant = yield* fake.approve(
          (yield* send("/suunto/connect", athlete)).headers.get("location") ??
            ""
        );

        const callback = yield* send(
          `/suunto/callback?${new URLSearchParams({ ...secondGrant }).toString()}`,
          athlete
        );

        expect(callback.headers.get("location")).toBe("/?suunto=connected");
        expect(callback.headers.get("set-cookie")).toBeNull();
        expect(yield* connected(athlete ?? "")).toBe(true);
      })
  );

  it.effect(
    "logs why a sign-in failed without logging the code, state, or athlete id",
    () =>
      Effect.gen(function* logsFailure() {
        const { fake, send } = yield* harness;
        const lines: string[] = [];

        const capture = Logger.formatJson.pipe(
          Logger.map((line) => lines.push(line))
        );

        const start = yield* send("/suunto/connect");
        const athlete = athleteCookie(start) ?? "";
        const grant = yield* fake.approve(start.headers.get("location") ?? "");

        yield* TestClock.adjust("11 minutes");

        const callback = yield* send(
          `/suunto/callback?${new URLSearchParams({ ...grant }).toString()}`,
          athlete
        ).pipe(Effect.provide(Logger.layer([capture])));

        const logged = lines.join("\n");

        expect(callback.headers.get("location")).toBe("/?suunto=expired");
        expect(logged).toContain("Suunto sign-in could not finish");
        expect(logged).toContain('"reason":"expired"');
        expect(logged).toContain('"path":"/suunto/callback"');
        expect(logged).not.toContain(grant.code);
        expect(logged).not.toContain(grant.state);
        expect(logged).not.toContain(athlete);
      })
  );

  it.effect("reports a cancelled Suunto sign-in without calling Suunto", () =>
    Effect.gen(function* cancelled() {
      const { fake, send } = yield* harness;

      const response = yield* send(
        "/suunto/callback?error=access_denied&state=anything"
      );

      expect(response.headers.get("location")).toBe("/?suunto=denied");
      expect((yield* fake.state).tokenCalls).toBe(0);
    })
  );
});
