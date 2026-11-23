import { SuuntoConnectionFailed } from "@rat-stack/core";
import type { SuuntoConnectionFailure } from "@rat-stack/core/contracts";
import { Effect, Option, Schema } from "effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import type * as HttpClientResponse from "effect/http/HttpClientResponse";

import { SuuntoConfig } from "./suunto-config.js";

export const AuthorizationServerSchema = Schema.Struct({
  authorization_endpoint: Schema.NonEmptyString,
  registration_endpoint: Schema.NonEmptyString,
  revocation_endpoint: Schema.optionalKey(Schema.NonEmptyString),
  token_endpoint: Schema.NonEmptyString,
});

export type AuthorizationServer = typeof AuthorizationServerSchema.Type;

const RegisteredClientSchema = Schema.Struct({
  client_id: Schema.NonEmptyString,
});

export const TokenResponseSchema = Schema.Struct({
  access_token: Schema.NonEmptyString,
  expires_in: Schema.optionalKey(Schema.Finite),
  refresh_token: Schema.optionalKey(Schema.NonEmptyString),
});

export type TokenResponse = typeof TokenResponseSchema.Type;

const OAuthErrorSchema = Schema.Struct({
  error: Schema.String,
  error_description: Schema.optionalKey(Schema.String),
});

const bodyKeys = (body: Schema.Json) =>
  Schema.decodeUnknownOption(Schema.Record(Schema.String, Schema.Json))(
    body
  ).pipe(
    Option.match({
      onNone: () => "a non-object body",
      onSome: (fields) => `fields ${Object.keys(fields).toSorted().join(", ")}`,
    })
  );

const failWith =
  (reason: SuuntoConnectionFailure) =>
  (cause: unknown): SuuntoConnectionFailed =>
    new SuuntoConnectionFailed({ cause, reason });

const reasonForStatus = (
  status: number,
  oauthError: Option.Option<{ readonly error: string }>
): SuuntoConnectionFailure => {
  const code = Option.match(oauthError, {
    onNone: () => "",
    onSome: ({ error }) => error,
  });

  if (code === "invalid_grant") {
    return "expired";
  }

  if (code === "access_denied") {
    return "denied";
  }

  return status >= 500 ? "unavailable" : "rejected";
};

const readJson = Effect.fn("SuuntoOAuth.readJson")(function* readJson<
  S extends Schema.Top & { readonly DecodingServices: never },
>(schema: S, response: HttpClientResponse.HttpClientResponse) {
  const where = `${response.request.method} ${response.request.url}`;

  const body = yield* response.json.pipe(
    Effect.mapError(() =>
      failWith("unavailable")(
        `${where} answered ${response.status} with a body that is not JSON`
      )
    )
  );

  if (response.status < 200 || response.status >= 300) {
    const oauthError = Schema.decodeUnknownOption(OAuthErrorSchema)(body);

    return yield* new SuuntoConnectionFailed({
      cause: {
        oauthError: Option.getOrNull(oauthError),
        request: where,
        status: response.status,
      },
      reason: reasonForStatus(response.status, oauthError),
    });
  }

  return yield* Schema.decodeUnknownEffect(schema)(body).pipe(
    Effect.mapError(() =>
      failWith("rejected")(
        `${where} answered ${response.status} with ${bodyKeys(body)}, which does not match the expected response`
      )
    )
  );
});

export const suuntoOAuth = Effect.gen(function* makeSuuntoOAuth() {
  const config = yield* SuuntoConfig;
  const http = yield* HttpClient.HttpClient;

  const send = (request: HttpClientRequest.HttpClientRequest) =>
    http
      .execute(HttpClientRequest.acceptJson(request))
      .pipe(Effect.mapError(failWith("unavailable")));

  const discover = send(
    HttpClientRequest.get(
      new URL("/.well-known/oauth-authorization-server", config.issuer)
    )
  ).pipe(
    Effect.flatMap((response) => readJson(AuthorizationServerSchema, response)),
    Effect.withSpan("SuuntoOAuth.discover")
  );

  const register = Effect.fn("SuuntoOAuth.register")(function* register(
    server: AuthorizationServer,
    redirectUri: string
  ) {
    const request = yield* HttpClientRequest.post(
      server.registration_endpoint
    ).pipe(
      HttpClientRequest.bodyJson({
        client_name: config.clientName,
        grant_types: ["authorization_code", "refresh_token"],
        redirect_uris: [redirectUri],
        response_types: ["code"],
        scope: "mcp:tools",
        token_endpoint_auth_method: "none",
      }),
      Effect.mapError(failWith("rejected"))
    );

    const registered = yield* readJson(
      RegisteredClientSchema,
      yield* send(request)
    );

    return registered.client_id;
  });

  const authorizeUrl = (
    server: AuthorizationServer,
    params: {
      readonly challenge: string;
      readonly clientId: string;
      readonly redirectUri: string;
      readonly state: string;
    }
  ) => {
    const url = new URL(server.authorization_endpoint);

    url.search = new URLSearchParams({
      client_id: params.clientId,
      code_challenge: params.challenge,
      code_challenge_method: "S256",
      redirect_uri: params.redirectUri,
      resource: config.mcpUrl,
      response_type: "code",
      scope: "mcp:tools",
      state: params.state,
    }).toString();

    return url.toString();
  };

  const token = Effect.fn("SuuntoOAuth.token")(function* token(
    server: AuthorizationServer,
    params: Readonly<Record<string, string>>
  ) {
    const response = yield* send(
      HttpClientRequest.post(server.token_endpoint).pipe(
        HttpClientRequest.bodyUrlParams({ ...params, resource: config.mcpUrl })
      )
    );

    return yield* readJson(TokenResponseSchema, response);
  });

  const revoke = Effect.fn("SuuntoOAuth.revoke")(function* revoke(
    server: AuthorizationServer,
    clientId: string,
    tokenValue: string
  ) {
    if (server.revocation_endpoint === undefined) {
      return;
    }

    yield* send(
      HttpClientRequest.post(server.revocation_endpoint).pipe(
        HttpClientRequest.bodyUrlParams({
          client_id: clientId,
          token: tokenValue,
        })
      )
    );
  });

  return { authorizeUrl, discover, register, revoke, token };
});
