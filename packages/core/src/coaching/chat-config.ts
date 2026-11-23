import { Config } from "effect";

import { ConfigService } from "../config-service.js";

export class CoachChatConfig extends ConfigService.Service<CoachChatConfig>()(
  "@rat-stack/core/CoachChatConfig",
  {
    maxMessages: Config.Int("CHAT_MAX_MESSAGES").pipe(Config.withDefault(50)),
    maxSteps: Config.Int("CHAT_MAX_STEPS").pipe(Config.withDefault(4)),
    turnTimeoutSeconds: Config.Int("CHAT_TURN_TIMEOUT_SECONDS").pipe(
      Config.withDefault(30)
    ),
  }
) {}
