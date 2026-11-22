import { ConfigService } from "@rat-stack/core";
import { Config } from "effect";

export class SuuntoConfig extends ConfigService.Service<SuuntoConfig>()(
  "@rat-stack/suunto/SuuntoConfig",
  {
    clientName: Config.String("SUUNTO_CLIENT_NAME").pipe(
      Config.withDefault("Suunto Coach")
    ),
    issuer: Config.String("SUUNTO_MCP_ISSUER").pipe(
      Config.withDefault("https://mcp.suunto.com")
    ),
    mcpUrl: Config.String("SUUNTO_MCP_URL").pipe(
      Config.withDefault("https://mcp.suunto.com/open/mcp")
    ),
    signInMinutes: Config.Int("SUUNTO_SIGN_IN_MINUTES").pipe(
      Config.withDefault(10)
    ),
    tokenKey: Config.Redacted("SUUNTO_TOKEN_KEY"),
  }
) {}
