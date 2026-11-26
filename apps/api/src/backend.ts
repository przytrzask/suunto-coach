import { toRpc } from "@rat-stack/capability/rpc";
import type {
  Caller,
  Coach,
  CoachChatConfig,
  SuuntoConnectionFailed,
  PlanRuns,
  PlanStore,
  SuuntoLink,
  TrainingHistory,
} from "@rat-stack/core";
import {
  accountCapabilities,
  coachingCapabilities,
  completeSignIn,
  completeSuuntoConnection,
  connectSuunto,
  CurrentAccount,
  CurrentAthlete,
  disconnectSuunto,
  SessionCookieJar,
  SignIn,
  SignInCaller,
  signOut,
} from "@rat-stack/core";
import {
  completeSignInContract,
  completeSuuntoConnectionContract,
  SIGN_IN_VERIFY_PATH,
  SIGN_OUT_PATH,
} from "@rat-stack/core/contracts";
import type {
  Account,
  AthleteId,
  SessionCookies,
} from "@rat-stack/core/contracts";
import {
  Context,
  Effect,
  Inspectable,
  Layer,
  Option,
  Redacted,
  Ref,
  Schema,
} from "effect";
import type * as LanguageModel from "effect/ai/LanguageModel";
import * as Digest from "effect/crypto/Digest";
import type * as SecureRandom from "effect/crypto/SecureRandom";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import { RpcSerialization, RpcServer } from "effect/rpc";

export const CONNECT_PATH = "/suunto/connect";

export const CALLBACK_PATH = "/suunto/callback";

export const DISCONNECT_PATH = "/suunto/disconnect";

export const ACCOUNT_RPC_PATH = "/rpc/account";

export const rpcProjection = toRpc(coachingCapabilities);

export const accountProjection = toRpc(accountCapabilities);

const ATHLETE_REFERENCE_CHARACTERS = 12;

const athleteReference = (athlete: AthleteId) =>
  Digest.Digest.use((digest) =>
    digest.digestHex(Digest.sha256, new TextEncoder().encode(athlete))
  ).pipe(Effect.map((hex) => hex.slice(0, ATHLETE_REFERENCE_CHARACTERS)));

const resolveAccount = (caller: Caller) =>
  SignIn.use((signIn) => signIn.session(caller)).pipe(
    Effect.catchTag("SignInUnavailable", (unavailable) =>
      Effect.logError(
        "Session lookup failed; treating the request as signed out"
      ).pipe(
        Effect.annotateLogs({
          cause: Inspectable.toStringUnknown(unavailable.cause),
        }),
        Effect.as(Option.none())
      )
    )
  );

const redirectWithCookies = (location: string, cookies: SessionCookies) => {
  const headers = new Headers({ "cache-control": "no-store", location });

  for (const cookie of cookies.cookies) {
    headers.append("set-cookie", Redacted.value(cookie));
  }

  return HttpServerResponse.fromWeb(
    new Response(null, { headers, status: 302 })
  );
};

const signInHomeWith = (outcome: string) =>
  HttpServerResponse.redirect(`/?signin=${encodeURIComponent(outcome)}`, {
    headers: { "cache-control": "no-store" },
  });

const signInFailed =
  (outcome: string) => (failure: { readonly _tag: string }) =>
    Effect.logWarning("Sign-in did not finish").pipe(
      Effect.annotateLogs({ failure: failure._tag }),
      Effect.as(signInHomeWith(outcome))
    );

const settingCookies = <E, R>(
  location: string,
  handler: Effect.Effect<unknown, E, R | SessionCookieJar>
) =>
  Effect.gen(function* settingSessionCookies() {
    const jar = yield* Ref.make<SessionCookies>({ cookies: [] });

    yield* handler.pipe(
      Effect.provideService(SessionCookieJar, {
        set: (cookies) => Ref.set(jar, cookies),
      })
    );

    return redirectWithCookies(location, yield* Ref.get(jar));
  });

const verify = (query: URLSearchParams) =>
  Schema.decodeUnknownEffect(completeSignInContract.input)({
    token: query.get("token") ?? undefined,
  }).pipe(
    Effect.flatMap((input) =>
      settingCookies("/?signin=signed-in", completeSignIn.handler(input))
    ),
    Effect.tap(() => Effect.logInfo("Signed in")),
    Effect.catchTags({
      SchemaError: signInFailed("expired"),
      SignInLinkInvalid: signInFailed("expired"),
      SignInThrottled: signInFailed("throttled"),
      SignInUnavailable: signInFailed("unavailable"),
    })
  );

const signOutRoute = settingCookies(
  "/?signin=signed-out",
  signOut.handler({})
).pipe(
  Effect.tap(() => Effect.logInfo("Signed out")),
  Effect.catchTag("SignInUnavailable", signInFailed("unavailable"))
);

const homeWith = (outcome: string) =>
  HttpServerResponse.redirect(`/?suunto=${encodeURIComponent(outcome)}`, {
    headers: { "cache-control": "no-store" },
  });

const failed = (message: string, failure: SuuntoConnectionFailed) =>
  Effect.logError(message).pipe(
    Effect.annotateLogs({
      cause: Inspectable.toStringUnknown(failure.cause),
      reason: failure.reason,
    }),
    Effect.as(homeWith(failure.reason))
  );

const connect = (callbackUrl: string) =>
  connectSuunto.handler({ callbackUrl }).pipe(
    Effect.map(({ authorizeUrl }) =>
      HttpServerResponse.redirect(authorizeUrl, {
        headers: { "cache-control": "no-store" },
      })
    ),
    Effect.tap(() => Effect.logInfo("Suunto sign-in started")),
    Effect.catchTag("SuuntoConnectionFailed", (failure) =>
      failed("Suunto sign-in could not start", failure)
    )
  );

const complete = (query: URLSearchParams) => {
  const suuntoError = query.get("error");

  if (suuntoError !== null) {
    return Effect.logWarning("Suunto returned the athlete with an error").pipe(
      Effect.annotateLogs({
        error: suuntoError,
        errorDescription: query.get("error_description") ?? "",
      }),
      Effect.as(
        homeWith(suuntoError === "access_denied" ? "denied" : "rejected")
      )
    );
  }

  return Schema.decodeUnknownEffect(completeSuuntoConnectionContract.input)({
    code: query.get("code") ?? undefined,
    state: query.get("state") ?? undefined,
  }).pipe(
    Effect.flatMap(completeSuuntoConnection.handler),
    Effect.tap(() => Effect.logInfo("Suunto connected")),
    Effect.as(homeWith("connected")),
    Effect.catchTags({
      SchemaError: () =>
        Effect.logWarning(
          "Suunto callback arrived without a usable code and state"
        ).pipe(Effect.as(homeWith("rejected"))),
      SuuntoConnectionFailed: (failure) =>
        failed("Suunto sign-in could not finish", failure),
    })
  );
};

const disconnect = disconnectSuunto.handler({}).pipe(
  Effect.tap(() => Effect.logInfo("Suunto disconnected")),
  Effect.as(homeWith("disconnected")),
  Effect.catchTag("SuuntoConnectionFailed", (failure) =>
    failed("Suunto disconnect failed", failure)
  )
);

export type BackendServices =
  | Coach
  | CoachChatConfig
  | Digest.Digest
  | LanguageModel.LanguageModel
  | PlanRuns
  | PlanStore
  | SecureRandom.SecureRandom
  | SignIn
  | SuuntoLink
  | TrainingHistory;

type RequestServices = BackendServices | CurrentAccount | SignInCaller;

const coachingHandler = (
  services: Context.Context<RequestServices | CurrentAthlete>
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

const accountHandler = (services: Context.Context<RequestServices>) =>
  RpcServer.toHttpEffect(accountProjection.group).pipe(
    Effect.provide(
      Layer.mergeAll(accountProjection.layer, RpcSerialization.layerJson).pipe(
        Layer.provide(Layer.succeedContext(services))
      )
    ),
    Effect.flatten,
    Effect.scoped
  );

const signedOutRpc = Effect.succeed(
  HttpServerResponse.text("Sign in first, then try again.", {
    headers: { "cache-control": "no-store" },
    status: 401,
  })
);

const isCoachingRpc = (url: URL) =>
  url.pathname === "/rpc" || url.pathname.startsWith("/rpc/");

const isSuuntoRoute = (url: URL) => url.pathname.startsWith("/suunto/");

const notFound = Effect.succeed(
  HttpServerResponse.text("Not found", { status: 404 })
);

const signedInRoute = (
  request: HttpServerRequest.HttpServerRequest,
  url: URL,
  services: Context.Context<RequestServices | CurrentAthlete>
): Effect.Effect<
  HttpServerResponse.HttpServerResponse,
  never,
  CurrentAthlete | HttpServerRequest.HttpServerRequest | SuuntoLink
> => {
  if (isCoachingRpc(url)) {
    return coachingHandler(services);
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

  return notFound;
};

const route = (
  request: HttpServerRequest.HttpServerRequest,
  url: URL,
  services: Context.Context<RequestServices>,
  account: Option.Option<Account>
): Effect.Effect<
  HttpServerResponse.HttpServerResponse,
  never,
  RequestServices | HttpServerRequest.HttpServerRequest
> => {
  if (
    url.pathname === ACCOUNT_RPC_PATH ||
    url.pathname === `${ACCOUNT_RPC_PATH}/`
  ) {
    return accountHandler(services);
  }

  if (url.pathname === SIGN_IN_VERIFY_PATH && request.method === "GET") {
    return verify(url.searchParams);
  }

  if (url.pathname === SIGN_OUT_PATH && request.method === "POST") {
    return signOutRoute;
  }

  if (Option.isNone(account)) {
    if (isCoachingRpc(url)) {
      return signedOutRpc;
    }

    return isSuuntoRoute(url)
      ? Effect.succeed(
          HttpServerResponse.redirect("/", {
            headers: { "cache-control": "no-store" },
          })
        )
      : notFound;
  }

  const withAthlete = Context.add(
    services,
    CurrentAthlete,
    account.value.athlete
  );

  return signedInRoute(request, url, withAthlete).pipe(
    Effect.provide(withAthlete)
  );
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

    const caller: Caller = {
      headers: new Headers({ ...request.headers }),
      origin: url.origin,
    };

    const account = yield* resolveAccount(caller).pipe(
      Effect.provide(services)
    );

    const requestServices = services.pipe(
      Context.add(SignInCaller, caller),
      Context.add(CurrentAccount, account)
    );

    const athleteRef = Option.isSome(account)
      ? yield* athleteReference(account.value.athlete).pipe(
          Effect.provide(services)
        )
      : "none";

    return yield* route(request, url, requestServices, account).pipe(
      Effect.provide(requestServices),
      Effect.catchCause((cause) =>
        Effect.logError("Backend request crashed", cause).pipe(
          Effect.as(
            HttpServerResponse.text(
              "Something went wrong. Try again; if it repeats, tell us the time it happened.",
              { status: 500 }
            )
          )
        )
      ),
      Effect.annotateLogs({
        athlete: athleteRef,
        method: request.method,
        path: url.pathname,
      })
    );
  });
