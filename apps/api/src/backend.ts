import { toRpc } from "@rat-stack/capability/rpc";
import type {
  Coach,
  PlanRuns,
  PlanStore,
  SuuntoLink,
  TrainingHistory,
} from "@rat-stack/core";
import {
  coachingCapabilities,
  completeSuuntoConnection,
  connectSuunto,
  CurrentAthlete,
  disconnectSuunto,
} from "@rat-stack/core";
import {
  AthleteIdSchema,
  completeSuuntoConnectionContract,
} from "@rat-stack/core/contracts";
import type { AthleteId } from "@rat-stack/core/contracts";
import { Context, Effect, Layer, Option, Schema } from "effect";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import { RpcSerialization, RpcServer } from "effect/rpc";

export const ATHLETE_COOKIE = "sc_athlete";

export const CONNECT_PATH = "/suunto/connect";

export const CALLBACK_PATH = "/suunto/callback";

export const DISCONNECT_PATH = "/suunto/disconnect";

const ATHLETE_COOKIE_DAYS = 400;

export const rpcProjection = toRpc(coachingCapabilities);

const AthleteCookieSchema = Schema.String.check(Schema.isUUID(4)).pipe(
  Schema.decodeTo(AthleteIdSchema)
);

const resolveAthlete = Effect.gen(function* resolveAthlete() {
  const request = yield* HttpServerRequest.HttpServerRequest;

  const existing = Schema.decodeUnknownOption(AthleteCookieSchema)(
    request.cookies[ATHLETE_COOKIE]
  );

  if (Option.isSome(existing)) {
    return { athlete: existing.value, minted: false };
  }

  const fresh = yield* (yield* SecureRandom.SecureRandom).uuidV4();

  const athlete = yield* Schema.decodeEffect(AthleteIdSchema)(fresh).pipe(
    Effect.orDie
  );

  return { athlete, minted: true };
});

const isLocalHost = (url: URL) =>
  url.hostname === "localhost" ||
  url.hostname === "127.0.0.1" ||
  url.hostname.endsWith(".localhost");

const remember = (
  response: HttpServerResponse.HttpServerResponse,
  athlete: AthleteId,
  minted: boolean,
  secure: boolean
) =>
  minted
    ? HttpServerResponse.setCookieUnsafe(response, ATHLETE_COOKIE, athlete, {
        httpOnly: true,
        maxAge: `${ATHLETE_COOKIE_DAYS} days`,
        path: "/",
        sameSite: "lax",
        secure,
      })
    : response;

const homeWith = (outcome: string) =>
  HttpServerResponse.redirect(`/?suunto=${encodeURIComponent(outcome)}`, {
    headers: { "cache-control": "no-store" },
  });

const connect = (callbackUrl: string) =>
  connectSuunto.handler({ callbackUrl }).pipe(
    Effect.map(({ authorizeUrl }) =>
      HttpServerResponse.redirect(authorizeUrl, {
        headers: { "cache-control": "no-store" },
      })
    ),
    Effect.catchTag("SuuntoConnectionFailed", (failure) =>
      Effect.succeed(homeWith(failure.reason))
    )
  );

const complete = (query: URLSearchParams) => {
  if (query.get("error") === "access_denied") {
    return Effect.succeed(homeWith("denied"));
  }

  return Schema.decodeUnknownEffect(completeSuuntoConnectionContract.input)({
    code: query.get("code") ?? undefined,
    state: query.get("state") ?? undefined,
  }).pipe(
    Effect.flatMap(completeSuuntoConnection.handler),
    Effect.as(homeWith("connected")),
    Effect.catchTags({
      SchemaError: () => Effect.succeed(homeWith("rejected")),
      SuuntoConnectionFailed: (failure) =>
        Effect.succeed(homeWith(failure.reason)),
    })
  );
};

const disconnect = disconnectSuunto.handler({}).pipe(
  Effect.as(homeWith("disconnected")),
  Effect.catchTag("SuuntoConnectionFailed", (failure) =>
    Effect.succeed(homeWith(failure.reason))
  )
);

export type BackendServices =
  | Coach
  | PlanRuns
  | PlanStore
  | SecureRandom.SecureRandom
  | SuuntoLink
  | TrainingHistory;

const rpcHandler = (
  services: Context.Context<BackendServices | CurrentAthlete>
) =>
  RpcServer.toHttpEffect(rpcProjection.group).pipe(
    Effect.provide(
      Layer.mergeAll(rpcProjection.layer, RpcSerialization.layerJson).pipe(
        Layer.provide(Layer.succeedContext(services))
      )
    ),
    Effect.flatten,
    Effect.scoped
  );

const route = (
  request: HttpServerRequest.HttpServerRequest,
  url: URL,
  services: Context.Context<BackendServices | CurrentAthlete>
): Effect.Effect<
  HttpServerResponse.HttpServerResponse,
  never,
  CurrentAthlete | HttpServerRequest.HttpServerRequest | SuuntoLink
> => {
  if (url.pathname === "/rpc" || url.pathname.startsWith("/rpc/")) {
    return rpcHandler(services);
  }

  if (url.pathname === CONNECT_PATH && request.method === "GET") {
    return connect(new URL(CALLBACK_PATH, url.origin).toString());
  }

  if (url.pathname === CALLBACK_PATH && request.method === "GET") {
    return complete(url.searchParams);
  }

  if (url.pathname === DISCONNECT_PATH && request.method === "POST") {
    return disconnect;
  }

  return Effect.succeed(HttpServerResponse.text("Not found", { status: 404 }));
};

export const handleBackend = (services: Context.Context<BackendServices>) =>
  Effect.gen(function* backend() {
    const request = yield* HttpServerRequest.HttpServerRequest;

    const url = URL.canParse(request.originalUrl)
      ? new URL(request.originalUrl)
      : Option.getOrElse(
          HttpServerRequest.toURL(request),
          () => new URL(request.url, "http://unknown.invalid")
        );

    const { athlete, minted } = yield* resolveAthlete.pipe(
      Effect.provide(services)
    );

    const withAthlete = Context.add(services, CurrentAthlete, athlete);

    const response = yield* route(request, url, withAthlete).pipe(
      Effect.provide(withAthlete)
    );

    return remember(
      response,
      athlete,
      minted,
      url.protocol === "https:" || !isLocalHost(url)
    );
  });
