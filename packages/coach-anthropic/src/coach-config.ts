import { ConfigService } from "@rat-stack/core";
import { Config } from "effect";

export class AnthropicCoachConfig extends ConfigService.Service<AnthropicCoachConfig>()(
  "@rat-stack/coach-anthropic/AnthropicCoachConfig",
  {
    apiKey: Config.Redacted("ANTHROPIC_API_KEY"),
    maxTokens: Config.Int("COACH_MAX_TOKENS").pipe(Config.withDefault(24_000)),
    model: Config.String("COACH_MODEL").pipe(
      Config.withDefault("claude-sonnet-5-5")
    ),
    timeoutSeconds: Config.Int("COACH_TIMEOUT_SECONDS").pipe(
      Config.withDefault(120)
    ),
  }
) {}
