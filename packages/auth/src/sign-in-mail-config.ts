import { ConfigService } from "@rat-stack/core";
import { Config } from "effect";

export class SignInMailConfig extends ConfigService.Service<SignInMailConfig>()(
  "@rat-stack/auth/SignInMailConfig",
  { sender: Config.NonEmptyString("SIGN_IN_SENDER") }
) {}
