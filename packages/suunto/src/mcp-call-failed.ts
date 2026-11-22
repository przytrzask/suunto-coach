import { Schema } from "effect";

export class McpCallFailed extends Schema.TaggedError<
  McpCallFailed,
  { readonly brand: unique symbol }
>()("McpCallFailed", {
  cause: Schema.Defect(),
  method: Schema.String,
  unauthorized: Schema.Boolean,
}) {
  override get message(): string {
    return this.unauthorized
      ? `Suunto MCP refused the access token for ${this.method}. Refresh the token or reconnect Suunto.`
      : `Suunto MCP call ${this.method} failed. Try again later.`;
  }
}
