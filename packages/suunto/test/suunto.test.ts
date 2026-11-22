import { describe, expect, it } from "@effect/vitest";
import {
  SuuntoLink,
  SuuntoNotConnected,
  TrainingHistory,
  TrainingHistoryUnavailable,
} from "@rat-stack/core";
import { AthleteIdSchema } from "@rat-stack/core/contracts";
import { Effect, Layer, Redacted, Schema } from "effect";
import * as Aead from "effect/crypto/Aead";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Base64Url from "effect/encoding/Base64Url";
import * as HttpClient from "effect/http/HttpClient";
import { TestClock } from "effect/testing";

import { SuuntoConfig } from "../src/suunto-config.js";
import { suuntoLayer } from "../src/suunto-layer.js";
import { ISSUER, MCP_URL, makeFakeSuunto } from "../src/testing.js";
import { SuuntoTokensSchema, tokenSeal } from "../src/token-seal.js";
import { memorySuuntoVaultLayer, SuuntoVault } from "../src/vault.js";

const athlete = Schema.decodeSync(AthleteIdSchema)("athlete-a");

const otherAthlete = Schema.decodeSync(AthleteIdSchema)("athlete-b");

const CALLBACK = "https://coach.test/suunto/callback";

const config = SuuntoConfig.configLayer({
  clientName: "Suunto Coach test",
  issuer: ISSUER,
  mcpUrl: MCP_URL,
  signInMinutes: 10,
  tokenKey: Redacted.make(Base64Url.encode(new Uint8Array(32).fill(7))),
});

const crypto = Layer.mergeAll(Aead.layerWebCrypto, Digest.layerWebCrypto).pipe(
  Layer.provideMerge(SecureRandom.layerWebCrypto)
);

const harness = Effect.gen(function* makeHarness() {
  const fake = yield* makeFakeSuunto.pipe(
    Effect.provide(Digest.layerWebCrypto)
  );

  const layer = suuntoLayer.pipe(
    Layer.provideMerge(memorySuuntoVaultLayer),
    Layer.provide(Layer.succeed(HttpClient.HttpClient, fake.client)),
    Layer.provide(config),
    Layer.provide(crypto),
    Layer.orDie
  );

  return { fake, layer };
});

const connect = (fake: Effect.Success<typeof makeFakeSuunto>, who = athlete) =>
  Effect.gen(function* connectAthlete() {
    const link = yield* SuuntoLink;
    const authorizeUrl = yield* link.begin(who, CALLBACK);
    const grant = yield* fake.approve(authorizeUrl);
    yield* link.complete(who, grant);

    return authorizeUrl;
  });

describe("Suunto connection", () => {
  it.effect(
    "signs in with PKCE, stores sealed tokens, and records the tool catalog",
    () =>
      Effect.gen(function* signIn() {
        const { fake, layer } = yield* harness;

        yield* Effect.gen(function* run() {
          const history = yield* TrainingHistory;
          const vault = yield* SuuntoVault;

          expect(yield* history.connected(athlete)).toBe(false);

          const authorizeUrl = new URL(yield* connect(fake));

          expect(authorizeUrl.origin).toBe(ISSUER);
          expect(authorizeUrl.searchParams.get("code_challenge_method")).toBe(
            "S256"
          );
          expect(authorizeUrl.searchParams.get("redirect_uri")).toBe(CALLBACK);
          expect(authorizeUrl.searchParams.get("resource")).toBe(MCP_URL);
          expect(yield* history.connected(athlete)).toBe(true);
          expect(yield* history.connected(otherAthlete)).toBe(false);

          const sealed = yield* vault.sealedTokens(athlete);
          const server = yield* fake.state;

          expect(sealed).toBeDefined();

          for (const token of server.accessTokens) {
            expect(sealed).not.toContain(token);
          }

          expect(server.mcpMethods).toStrictEqual([
            "initialize",
            "notifications/initialized",
            "tools/list",
          ]);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect("registers one Suunto client per callback URL", () =>
    Effect.gen(function* registerOnce() {
      const { fake, layer } = yield* harness;

      yield* Effect.gen(function* run() {
        const link = yield* SuuntoLink;
        yield* link.begin(athlete, CALLBACK);
        yield* link.begin(otherAthlete, CALLBACK);
        yield* link.begin(athlete, "http://localhost:5173/suunto/callback");

        expect((yield* fake.state).registrations).toBe(2);
      }).pipe(Effect.provide(layer));
    })
  );

  it.effect(
    "refuses callbacks that are not https or not the callback path",
    () =>
      Effect.gen(function* refuseCallbacks() {
        const { fake, layer } = yield* harness;

        yield* Effect.gen(function* run() {
          const link = yield* SuuntoLink;

          for (const callback of [
            "http://coach.test/suunto/callback",
            "https://coach.test/elsewhere",
            "https://coach.test/suunto/callback?next=https://evil.test",
          ]) {
            const failure = yield* Effect.flip(link.begin(athlete, callback));
            expect(failure.reason).toBe("rejected");
          }

          expect((yield* fake.state).registrations).toBe(0);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "rejects a sign-in state used by another athlete, reused, or expired",
    () =>
      Effect.gen(function* rejectStates() {
        const { fake, layer } = yield* harness;

        yield* Effect.gen(function* run() {
          const link = yield* SuuntoLink;
          const history = yield* TrainingHistory;

          const foreign = yield* fake.approve(
            yield* link.begin(athlete, CALLBACK)
          );

          const stolen = yield* Effect.flip(
            link.complete(otherAthlete, foreign)
          );

          expect(stolen.reason).toBe("expired");
          const reused = yield* Effect.flip(link.complete(athlete, foreign));
          expect(reused.reason).toBe("expired");

          const late = yield* fake.approve(
            yield* link.begin(athlete, CALLBACK)
          );

          yield* TestClock.adjust("11 minutes");
          const expired = yield* Effect.flip(link.complete(athlete, late));
          expect(expired.reason).toBe("expired");

          expect(yield* history.connected(athlete)).toBe(false);
          expect(yield* history.connected(otherAthlete)).toBe(false);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect("refreshes an expired access token before calling Suunto", () =>
    Effect.gen(function* refresh() {
      const { fake, layer } = yield* harness;

      yield* Effect.gen(function* run() {
        const history = yield* TrainingHistory;
        yield* connect(fake);
        yield* fake.expireAccessTokens;
        yield* TestClock.adjust("2 hours");

        const failure = yield* Effect.flip(
          history.recent(athlete, { from: "2026-10-01", to: "2026-11-01" })
        );

        expect(failure).toBeInstanceOf(TrainingHistoryUnavailable);
        expect((yield* fake.state).tokenCalls).toBe(2);
        expect((yield* fake.state).mcpMethods.at(-1)).toBe("tools/list");
      }).pipe(Effect.provide(layer));
    })
  );

  it.effect(
    "forgets the connection when Suunto refuses the refresh token",
    () =>
      Effect.gen(function* refreshRefused() {
        const { fake, layer } = yield* harness;

        yield* Effect.gen(function* run() {
          const history = yield* TrainingHistory;
          yield* connect(fake);
          yield* fake.forgetRefreshTokens;
          yield* TestClock.adjust("2 hours");

          const failure = yield* Effect.flip(
            history.recent(athlete, { from: "2026-10-01", to: "2026-11-01" })
          );

          expect(failure).toBeInstanceOf(SuuntoNotConnected);
          expect(yield* history.connected(athlete)).toBe(false);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect("disconnect revokes the refresh token and forgets the tokens", () =>
    Effect.gen(function* disconnect() {
      const { fake, layer } = yield* harness;

      yield* Effect.gen(function* run() {
        const link = yield* SuuntoLink;
        const history = yield* TrainingHistory;
        yield* connect(fake);
        const [refresh] = (yield* fake.state).refreshTokens;

        yield* link.disconnect(athlete);

        expect((yield* fake.state).revoked).toStrictEqual([refresh]);
        expect(yield* history.connected(athlete)).toBe(false);
      }).pipe(Effect.provide(layer));
    })
  );
});

const Tokens = Schema.Struct({
  ...SuuntoTokensSchema.fields,
  expiresAt: Schema.Int.check(
    Schema.isBetween({ maximum: 4_102_444_800_000, minimum: 1 })
  ),
});

describe("token seal", () => {
  it.effect.prop(
    "opens what it sealed, and only for the same athlete",
    {
      first: AthleteIdSchema,
      second: AthleteIdSchema,
      tokens: Tokens,
    },
    ({ first, second, tokens }) =>
      Effect.gen(function* roundTrip() {
        const seal = yield* tokenSeal;
        const sealed = yield* seal.seal(first, tokens);

        expect(yield* seal.open(first, sealed)).toEqual(tokens);

        if (first !== second) {
          const opened = yield* Effect.flip(seal.open(second, sealed));
          expect(opened._tag).toBe("TokenSealBroken");
        }
      }).pipe(Effect.provide(Layer.mergeAll(config, crypto))),
    { arbitrary: { runs: 50 } }
  );
});
