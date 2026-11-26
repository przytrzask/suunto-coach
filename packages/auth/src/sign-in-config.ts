import { ConfigService } from "@rat-stack/core";
import { Config } from "effect";

export class SignInConfig extends ConfigService.Service<SignInConfig>()(
  "@rat-stack/auth/SignInConfig",
  {
    emailLimit: Config.Int("SIGN_IN_EMAIL_LIMIT").pipe(Config.withDefault(3)),
    linkMinutes: Config.Int("SIGN_IN_LINK_MINUTES").pipe(
      Config.withDefault(15)
    ),
    sessionDays: Config.Int("SESSION_DAYS").pipe(Config.withDefault(30)),
  }
) {}

export const EMAIL_LIMIT_PERIOD_SECONDS = 60;
