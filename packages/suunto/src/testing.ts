import { Effect, Predicate, Ref, Schema } from "effect";
import * as Digest from "effect/crypto/Digest";
import * as Base64Url from "effect/encoding/Base64Url";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

export const ISSUER = "https://suunto.test";

export const MCP_URL = `${ISSUER}/open/mcp`;

const SESSION = "session-1";

const TOOLS = [
  {
    description: "List workouts in a date range",
    inputSchema: { properties: { since: { type: "string" } }, type: "object" },
    name: "list_workouts",
  },
];

interface IssuedCode {
  readonly challenge: string;
  readonly clientId: string;
  readonly redirectUri: string;
}

export interface FakeSuuntoState {
  readonly accessTokens: ReadonlySet<string>;
  readonly codes: ReadonlyMap<string, IssuedCode>;
  readonly issued: number;
  readonly mcpMethods: readonly string[];
  readonly refreshTokens: ReadonlySet<string>;
  readonly registrations: number;
  readonly revoked: readonly string[];
  readonly tokenCalls: number;
}

const initial: FakeSuuntoState = {
  accessTokens: new Set(),
  codes: new Map(),
  issued: 0,
  mcpMethods: [],
  refreshTokens: new Set(),
  registrations: 0,
  revoked: [],
  tokenCalls: 0,
};

const json = (
  body: Readonly<Record<string, Schema.Json>>,
  status = 200,
  headers: Readonly<Record<string, string>> = {}
) => Response.json(body, { headers, status });

const empty = (status: number) => new Response(null, { status });

const RpcMessage = Schema.fromJsonString(
  Schema.Struct({
    id: Schema.optionalKey(Schema.Finite),
    method: Schema.String,
  })
);

const requestText = (request: HttpClientRequest.HttpClientRequest) =>
  Predicate.isTagged(request.body, "Uint8Array")
    ? new TextDecoder().decode(request.body.body)
    : "";

const without = <A>(set: ReadonlySet<A>, value: A) => {
  const next = new Set(set);
  next.delete(value);

  return next;
};

export const makeFakeSuunto = Effect.gen(function* makeFakeSuunto() {
  const state = yield* Ref.make(initial);
  const digest = yield* Digest.Digest;

  const challengeOf = (verifier: string) =>
    digest
      .digest(Digest.sha256, new TextEncoder().encode(verifier))
      .pipe(Effect.map(Base64Url.encode));

  const label = (prefix: string) =>
    Ref.updateAndGet(state, (current) => ({
      ...current,
      issued: current.issued + 1,
    })).pipe(Effect.map(({ issued }) => `${prefix}-${issued}`));

  const issueTokens = Effect.fn("FakeSuunto.issueTokens")(function* issue() {
    const access = yield* label("access");
    const refresh = yield* label("refresh");

    yield* Ref.update(state, (current) => ({
      ...current,
      accessTokens: new Set(current.accessTokens).add(access),
      refreshTokens: new Set(current.refreshTokens).add(refresh),
    }));

    return json({
      access_token: access,
      expires_in: 3600,
      refresh_token: refresh,
      token_type: "Bearer",
    });
  });

  const register = Ref.updateAndGet(state, (current) => ({
    ...current,
    registrations: current.registrations + 1,
  })).pipe(
    Effect.map(({ registrations }) =>
      json({ client_id: `client-${registrations}` }, 201)
    )
  );

  const exchangeCode = Effect.fn("FakeSuunto.exchangeCode")(
    function* exchangeCode(form: URLSearchParams) {
      const code = form.get("code") ?? "";
      const issued = (yield* Ref.get(state)).codes.get(code);
      const challenge = yield* challengeOf(form.get("code_verifier") ?? "");

      if (
        issued?.clientId !== form.get("client_id") ||
        issued?.redirectUri !== form.get("redirect_uri") ||
        issued?.challenge !== challenge
      ) {
        return json({ error: "invalid_grant" }, 400);
      }

      yield* Ref.update(state, (current) => {
        const codes = new Map(current.codes);
        codes.delete(code);

        return { ...current, codes };
      });

      return yield* issueTokens();
    }
  );

  const refreshTokens = Effect.fn("FakeSuunto.refresh")(function* refresh(
    form: URLSearchParams
  ) {
    const token = form.get("refresh_token") ?? "";

    if (!(yield* Ref.get(state)).refreshTokens.has(token)) {
      return json({ error: "invalid_grant" }, 400);
    }

    yield* Ref.update(state, (current) => ({
      ...current,
      refreshTokens: without(current.refreshTokens, token),
    }));

    return yield* issueTokens();
  });

  const token = Effect.fn("FakeSuunto.token")(function* token(text: string) {
    const form = new URLSearchParams(text);

    yield* Ref.update(state, (current) => ({
      ...current,
      tokenCalls: current.tokenCalls + 1,
    }));

    if (form.get("resource") !== MCP_URL) {
      return json({ error: "invalid_target" }, 400);
    }

    if (form.get("grant_type") === "authorization_code") {
      return yield* exchangeCode(form);
    }

    if (form.get("grant_type") === "refresh_token") {
      return yield* refreshTokens(form);
    }

    return json({ error: "unsupported_grant_type" }, 400);
  });

  const revoke = (text: string) => {
    const revoked = new URLSearchParams(text).get("token") ?? "";

    return Ref.update(state, (current) => ({
      ...current,
      refreshTokens: without(current.refreshTokens, revoked),
      revoked: [...current.revoked, revoked],
    })).pipe(Effect.as(empty(200)));
  };

  const mcp = Effect.fn("FakeSuunto.mcp")(function* mcp(
    headers: Readonly<Record<string, string | undefined>>,
    text: string
  ) {
    const bearer = (headers.authorization ?? "").replace(/^Bearer /u, "");

    if (!(yield* Ref.get(state)).accessTokens.has(bearer)) {
      return empty(401);
    }

    const message = yield* Schema.decodeEffect(RpcMessage)(text).pipe(
      Effect.orDie
    );

    yield* Ref.update(state, (current) => ({
      ...current,
      mcpMethods: [...current.mcpMethods, message.method],
    }));

    if (message.method === "initialize") {
      return json(
        {
          id: message.id ?? null,
          jsonrpc: "2.0",
          result: { protocolVersion: "2025-06-18" },
        },
        200,
        { "mcp-session-id": SESSION }
      );
    }

    if (headers["mcp-session-id"] !== SESSION) {
      return empty(400);
    }

    if (message.method === "notifications/initialized") {
      return empty(202);
    }

    if (message.method === "tools/list") {
      const reply = JSON.stringify({
        id: message.id,
        jsonrpc: "2.0",
        result: { tools: TOOLS },
      });

      return new Response(`event: message\ndata: ${reply}\n\n`, {
        headers: { "content-type": "text/event-stream" },
      });
    }

    return json({
      error: { code: -32_601, message: "method not found" },
      id: message.id ?? null,
      jsonrpc: "2.0",
    });
  });

  const route = (request: HttpClientRequest.HttpClientRequest) => {
    const url = new URL(request.url);
    const text = requestText(request);

    if (url.pathname === "/.well-known/oauth-authorization-server") {
      return Effect.succeed(
        json({
          authorization_endpoint: `${ISSUER}/oauth2/authorize`,
          registration_endpoint: `${ISSUER}/mcp/oauth2/register`,
          revocation_endpoint: `${ISSUER}/oauth2/revoke`,
          token_endpoint: `${ISSUER}/oauth2/token`,
        })
      );
    }

    const routes = new Map<string, () => Effect.Effect<Response>>([
      [`${ISSUER}/mcp/oauth2/register`, () => register],
      [`${ISSUER}/oauth2/revoke`, () => revoke(text)],
      [`${ISSUER}/oauth2/token`, () => token(text)],
      [MCP_URL, () => mcp(request.headers, text)],
    ]);

    const handler = routes.get(url.toString());

    return handler === undefined || request.method !== "POST"
      ? Effect.succeed(empty(404))
      : handler();
  };

  const client = HttpClient.make((request) =>
    route(request).pipe(
      Effect.map((response) => HttpClientResponse.fromWeb(request, response))
    )
  );

  const approve = Effect.fn("FakeSuunto.approve")(function* approve(
    authorizeUrl: string
  ) {
    const url = new URL(authorizeUrl);
    const code = yield* label("code");

    yield* Ref.update(state, (current) => ({
      ...current,
      codes: new Map(current.codes).set(code, {
        challenge: url.searchParams.get("code_challenge") ?? "",
        clientId: url.searchParams.get("client_id") ?? "",
        redirectUri: url.searchParams.get("redirect_uri") ?? "",
      }),
    }));

    return { code, state: url.searchParams.get("state") ?? "" };
  });

  const expireAccessTokens = Ref.update(state, (current) => ({
    ...current,
    accessTokens: new Set<string>(),
  }));

  const forgetRefreshTokens = Ref.update(state, (current) => ({
    ...current,
    refreshTokens: new Set<string>(),
  }));

  return {
    approve,
    client,
    expireAccessTokens,
    forgetRefreshTokens,
    state: Ref.get(state),
  };
});
