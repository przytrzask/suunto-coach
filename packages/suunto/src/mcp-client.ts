import { Effect, Ref, Schema } from "effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import { McpCallFailed } from "./mcp-call-failed.js";
import { SuuntoConfig } from "./suunto-config.js";

export { McpCallFailed } from "./mcp-call-failed.js";

export const MCP_PROTOCOL_VERSION = "2025-06-18";

const SESSION_HEADER = "mcp-session-id";

const ERROR_BODY_CHARACTERS = 300;

const JsonRpcResponseSchema = Schema.Struct({
  error: Schema.optionalKey(
    Schema.Struct({ code: Schema.Finite, message: Schema.String })
  ),
  id: Schema.optionalKey(Schema.Union([Schema.Finite, Schema.String])),
  result: Schema.optionalKey(Schema.Json),
});

const JsonRpcResponseText = Schema.fromJsonString(JsonRpcResponseSchema);

type JsonRpcResponse = typeof JsonRpcResponseSchema.Type;

export const ToolSchema = Schema.Struct({
  description: Schema.optionalKey(Schema.String),
  inputSchema: Schema.optionalKey(Schema.Json),
  name: Schema.String,
  outputSchema: Schema.optionalKey(Schema.Json),
});

const ToolListSchema = Schema.Struct({
  nextCursor: Schema.optionalKey(Schema.String),
  tools: Schema.Array(ToolSchema),
});

export type McpTool = typeof ToolSchema.Type;

export type McpParams = Readonly<Record<string, Schema.Json>>;

export type McpCall = (
  method: string,
  params: McpParams
) => Effect.Effect<Schema.Json, McpCallFailed>;

const payloads = (body: string, contentType: string): readonly string[] => {
  if (body.trim().length === 0) {
    return [];
  }

  if (!contentType.includes("text/event-stream")) {
    return [body];
  }

  return body
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice("data:".length).trim())
    .filter((payload) => payload.length > 0);
};

const sessionHeaders = (session: string | undefined) => {
  const headers = {
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": MCP_PROTOCOL_VERSION,
  };

  return session === undefined
    ? headers
    : { ...headers, [SESSION_HEADER]: session };
};

export const mcpClient = Effect.gen(function* makeMcpClient() {
  const config = yield* SuuntoConfig;
  const http = yield* HttpClient.HttpClient;

  const post = Effect.fn("SuuntoMcp.post")(function* post(
    accessToken: string,
    session: string | undefined,
    method: string,
    message: McpParams
  ) {
    const failed = (cause: unknown) =>
      new McpCallFailed({ cause, method, unauthorized: false });

    const request = yield* HttpClientRequest.post(config.mcpUrl).pipe(
      HttpClientRequest.bearerToken(accessToken),
      HttpClientRequest.setHeaders(sessionHeaders(session)),
      HttpClientRequest.bodyJson({ jsonrpc: "2.0", method, ...message }),
      Effect.mapError(failed)
    );

    const response = yield* http.execute(request).pipe(Effect.mapError(failed));

    if (response.status === 401 || response.status === 403) {
      return yield* new McpCallFailed({
        cause: { status: response.status },
        method,
        unauthorized: true,
      });
    }

    const body = yield* response.text.pipe(Effect.mapError(failed));

    if (response.status < 200 || response.status >= 300) {
      return yield* failed({
        body: body.slice(0, ERROR_BODY_CHARACTERS),
        status: response.status,
      });
    }

    const replies: JsonRpcResponse[] = [];

    for (const payload of payloads(
      body,
      response.headers["content-type"] ?? ""
    )) {
      replies.push(
        yield* Schema.decodeEffect(JsonRpcResponseText)(payload).pipe(
          Effect.mapError(() =>
            failed(
              `answered ${response.status} with a payload that is not a JSON-RPC response`
            )
          )
        )
      );
    }

    return { replies, session: response.headers[SESSION_HEADER] ?? session };
  });

  const withSession = <A, E, R>(
    accessToken: string,
    use: (call: McpCall) => Effect.Effect<A, E, R>
  ): Effect.Effect<A, E | McpCallFailed, R> =>
    Effect.gen(function* runSession() {
      const ids = yield* Ref.make(1);

      const { session } = yield* post(accessToken, undefined, "initialize", {
        id: 1,
        params: {
          capabilities: {},
          clientInfo: { name: "suunto-coach", version: "0.1.0" },
          protocolVersion: MCP_PROTOCOL_VERSION,
        },
      });

      yield* post(accessToken, session, "notifications/initialized", {});

      const call: McpCall = Effect.fn("SuuntoMcp.call")(function* call(
        method: string,
        params: McpParams
      ) {
        const id = yield* Ref.updateAndGet(ids, (current) => current + 1);

        const { replies } = yield* post(accessToken, session, method, {
          id,
          params,
        });

        const reply = replies.find((candidate) => candidate.id === id);

        if (reply === undefined) {
          return yield* new McpCallFailed({
            cause: "no JSON-RPC reply with the request id",
            method,
            unauthorized: false,
          });
        }

        if (reply.error !== undefined) {
          return yield* new McpCallFailed({
            cause: reply.error,
            method,
            unauthorized: false,
          });
        }

        return reply.result ?? null;
      });

      return yield* use(call);
    }).pipe(Effect.withSpan("SuuntoMcp.withSession"));

  const listTools = (accessToken: string) =>
    withSession(accessToken, (call) =>
      call("tools/list", {}).pipe(
        Effect.flatMap((result) =>
          Schema.decodeUnknownEffect(ToolListSchema)(result).pipe(
            Effect.mapError(
              () =>
                new McpCallFailed({
                  cause:
                    "tools/list result does not match the MCP tool list shape",
                  method: "tools/list",
                  unauthorized: false,
                })
            )
          )
        ),
        Effect.map(({ tools }) => tools)
      )
    );

  return { listTools, withSession };
});
