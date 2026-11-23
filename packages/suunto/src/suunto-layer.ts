import {
  SuuntoConnectionFailed,
  SuuntoLink,
  SuuntoNotConnected,
  TrainingHistory,
  TrainingHistoryUnavailable,
} from "@rat-stack/core";
import type { AthleteId } from "@rat-stack/core/contracts";
import { Clock, Effect, Layer } from "effect";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Base64Url from "effect/encoding/Base64Url";

import { mcpClient } from "./mcp-client.js";
import type { TokenResponse } from "./oauth.js";
import { suuntoOAuth } from "./oauth.js";
import { SuuntoConfig } from "./suunto-config.js";
import {
  fetchRange,
  LIST_WORKOUTS_TOOL,
  SUUNTO_PAGE_LIMIT,
  suuntoWindows,
  workoutsFromToolResult,
} from "./suunto-workouts.js";
import type { SuuntoTokens } from "./token-seal.js";
import { tokenSeal } from "./token-seal.js";
import type { SuuntoVaultUnavailable } from "./vault.js";
import { SuuntoVault } from "./vault.js";

export const CALLBACK_PATH = "/suunto/callback";

const REFRESH_MARGIN_MS = 60_000;

const MAX_HISTORY_WORKOUTS = 500;

const DEFAULT_TOKEN_SECONDS = 3600;

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

const isAllowedCallback = (callbackUrl: string) => {
  const url = new URL(callbackUrl);

  const local =
    LOCAL_HOSTS.has(url.hostname) || url.hostname.endsWith(".localhost");

  return (
    url.pathname === CALLBACK_PATH &&
    url.search === "" &&
    url.hash === "" &&
    (url.protocol === "https:" || local)
  );
};

const toTokens = (
  clientId: string,
  response: TokenResponse,
  previousRefresh: string | undefined,
  now: number
): SuuntoTokens => {
  const tokens = {
    accessToken: response.access_token,
    clientId,
    expiresAt:
      now + Math.round((response.expires_in ?? DEFAULT_TOKEN_SECONDS) * 1000),
  };

  const refreshToken = response.refresh_token ?? previousRefresh;

  return refreshToken === undefined ? tokens : { ...tokens, refreshToken };
};

const connectionFailure =
  (reason: SuuntoConnectionFailed["reason"]) => (cause: unknown) =>
    new SuuntoConnectionFailed({ cause, reason });

export const suuntoLayer = Layer.unwrap(
  Effect.gen(function* makeSuuntoLayer() {
    const config = yield* SuuntoConfig;
    const vault = yield* SuuntoVault;
    const random = yield* SecureRandom.SecureRandom;
    const digest = yield* Digest.Digest;
    const oauth = yield* suuntoOAuth;
    const mcp = yield* mcpClient;
    const seal = yield* tokenSeal;

    const randomToken = random
      .randomBytes(32)
      .pipe(Effect.map(Base64Url.encode));

    const storedTokens = Effect.fn("Suunto.storedTokens")(
      function* storedTokens(athlete: AthleteId) {
        const sealed = yield* vault.sealedTokens(athlete);

        return sealed === undefined
          ? undefined
          : yield* seal.open(athlete, sealed);
      }
    );

    const saveTokens = (athlete: AthleteId, tokens: SuuntoTokens) =>
      seal
        .seal(athlete, tokens)
        .pipe(
          Effect.flatMap((sealed) => vault.saveSealedTokens(athlete, sealed))
        );

    const recordToolCatalog = (accessToken: string) =>
      mcp.listTools(accessToken).pipe(
        Effect.flatMap((tools) => vault.saveToolCatalog(JSON.stringify(tools))),
        Effect.tap(() =>
          Effect.logInfo("Recorded the Suunto MCP tool catalog")
        ),
        Effect.catchCause((cause) =>
          Effect.logWarning(
            "Could not record the Suunto MCP tool catalog",
            cause
          )
        )
      );

    const freshAccessToken = Effect.fn("Suunto.freshAccessToken")(
      function* freshAccessToken(athlete: AthleteId) {
        const tokens = yield* storedTokens(athlete);

        if (tokens === undefined) {
          return yield* new SuuntoNotConnected();
        }

        const now = yield* Clock.currentTimeMillis;

        if (tokens.expiresAt - REFRESH_MARGIN_MS > now) {
          return tokens.accessToken;
        }

        if (tokens.refreshToken === undefined) {
          yield* vault.forgetTokens(athlete);

          return yield* new SuuntoNotConnected();
        }

        const server = yield* oauth.discover;

        const refreshed = yield* oauth
          .token(server, {
            client_id: tokens.clientId,
            grant_type: "refresh_token",
            refresh_token: tokens.refreshToken,
          })
          .pipe(
            Effect.catchTag(
              "SuuntoConnectionFailed",
              (
                failure
              ): Effect.Effect<
                never,
                | SuuntoConnectionFailed
                | SuuntoNotConnected
                | SuuntoVaultUnavailable
              > =>
                failure.reason === "unavailable"
                  ? Effect.fail(failure)
                  : vault
                      .forgetTokens(athlete)
                      .pipe(
                        Effect.andThen(Effect.fail(new SuuntoNotConnected()))
                      )
            )
          );

        const next = toTokens(
          tokens.clientId,
          refreshed,
          tokens.refreshToken,
          yield* Clock.currentTimeMillis
        );

        yield* saveTokens(athlete, next);

        return next.accessToken;
      }
    );

    const claimSignIn = Effect.fn("SuuntoLink.claimSignIn")(
      function* claimSignIn(athlete: AthleteId, state: string) {
        const pending = yield* vault.takePending(state);
        const now = yield* Clock.currentTimeMillis;

        if (
          pending !== undefined &&
          pending.athlete === athlete &&
          pending.expiresAt >= now
        ) {
          return pending;
        }

        return yield* new SuuntoConnectionFailed({
          cause: "unknown, foreign, or expired sign-in state",
          reason: "expired",
        });
      }
    );

    const link = SuuntoLink.of({
      begin: Effect.fn("SuuntoLink.begin")(
        function* begin(athlete, callbackUrl) {
          if (!isAllowedCallback(callbackUrl)) {
            return yield* new SuuntoConnectionFailed({
              cause: `callback ${callbackUrl} must be https and end in ${CALLBACK_PATH}`,
              reason: "rejected",
            });
          }

          const server = yield* oauth.discover;
          const known = yield* vault.clientFor(callbackUrl);

          const clientId =
            known ?? (yield* oauth.register(server, callbackUrl));

          if (known === undefined) {
            yield* vault.saveClient(callbackUrl, clientId);
          }

          const verifier = yield* randomToken;
          const state = yield* randomToken;

          const challenge = Base64Url.encode(
            yield* digest.digest(
              Digest.sha256,
              new TextEncoder().encode(verifier)
            )
          );

          const now = yield* Clock.currentTimeMillis;

          yield* vault.savePending(state, {
            athlete,
            clientId,
            expiresAt: now + config.signInMinutes * 60_000,
            redirectUri: callbackUrl,
            verifier,
          });

          return oauth.authorizeUrl(server, {
            challenge,
            clientId,
            redirectUri: callbackUrl,
            state,
          });
        },
        Effect.catchTag(
          "SuuntoVaultUnavailable",
          connectionFailure("unavailable")
        )
      ),
      complete: Effect.fn("SuuntoLink.complete")(
        function* complete(athlete, grant) {
          const pending = yield* claimSignIn(athlete, grant.state);

          const server = yield* oauth.discover;

          const response = yield* oauth.token(server, {
            client_id: pending.clientId,
            code: grant.code,
            code_verifier: pending.verifier,
            grant_type: "authorization_code",
            redirect_uri: pending.redirectUri,
          });

          const tokens = toTokens(
            pending.clientId,
            response,
            undefined,
            yield* Clock.currentTimeMillis
          );

          yield* saveTokens(athlete, tokens);
          yield* recordToolCatalog(tokens.accessToken);
        },
        Effect.catchTags({
          SuuntoVaultUnavailable: connectionFailure("unavailable"),
          TokenSealBroken: connectionFailure("unavailable"),
        })
      ),
      disconnect: Effect.fn("SuuntoLink.disconnect")(
        function* disconnect(athlete) {
          const tokens = yield* storedTokens(athlete).pipe(
            Effect.catchTag("TokenSealBroken", () => Effect.undefined)
          );

          if (tokens !== undefined) {
            yield* oauth.discover.pipe(
              Effect.flatMap((server) =>
                oauth.revoke(
                  server,
                  tokens.clientId,
                  tokens.refreshToken ?? tokens.accessToken
                )
              ),
              Effect.catchCause((cause) =>
                Effect.logWarning("Suunto token revocation failed", cause)
              )
            );
          }

          yield* vault.forgetTokens(athlete);
        },
        Effect.catchTag(
          "SuuntoVaultUnavailable",
          connectionFailure("unavailable")
        )
      ),
    });

    const history = TrainingHistory.of({
      connected: (athlete) =>
        vault.sealedTokens(athlete).pipe(
          Effect.map((sealed) => sealed !== undefined),
          Effect.catchCause((cause) =>
            Effect.logWarning("Suunto connection lookup failed", cause).pipe(
              Effect.as(false)
            )
          )
        ),
      recent: Effect.fn("TrainingHistory.recent")(
        function* recent(athlete, window) {
          const accessToken = yield* freshAccessToken(athlete);

          const range = fetchRange(window);

          const pages = yield* mcp.withSession(accessToken, (call) =>
            Effect.forEach(
              suuntoWindows(range.from, range.to),
              (dates) =>
                call("tools/call", {
                  arguments: { ...dates, limit: SUUNTO_PAGE_LIMIT },
                  name: LIST_WORKOUTS_TOOL,
                }).pipe(Effect.flatMap(workoutsFromToolResult)),
              { concurrency: 1 }
            )
          );

          const byId = new Map(
            pages.flat().map(({ id, workout }) => [id, workout] as const)
          );

          const workouts = [...byId.values()]
            .filter(
              (workout) =>
                workout.startedOn >= window.from &&
                workout.startedOn < window.to
            )
            .toSorted((left, right) =>
              left.startedOn.localeCompare(right.startedOn)
            )
            .slice(-MAX_HISTORY_WORKOUTS);

          return { from: window.from, to: window.to, workouts };
        },
        Effect.catchTags({
          McpCallFailed: (cause) =>
            Effect.fail(
              new TrainingHistoryUnavailable({
                cause,
                phase: cause.unauthorized ? "connect" : "call",
              })
            ),
          SuuntoConnectionFailed: (cause) =>
            Effect.fail(
              new TrainingHistoryUnavailable({ cause, phase: "connect" })
            ),
          SuuntoVaultUnavailable: (cause) =>
            Effect.fail(
              new TrainingHistoryUnavailable({ cause, phase: "connect" })
            ),
          TokenSealBroken: (cause) =>
            Effect.fail(
              new TrainingHistoryUnavailable({ cause, phase: "connect" })
            ),
        })
      ),
    });

    return Layer.mergeAll(
      Layer.succeed(SuuntoLink, link),
      Layer.succeed(TrainingHistory, history)
    );
  })
);
