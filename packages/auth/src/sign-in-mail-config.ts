import { ConfigService } from "@rat-stack/core";
import { Config } from "effect";

export class SignInMailConfig extends ConfigService.Service<SignInMailConfig>()(
  "@rat-stack/auth/SignInMailConfig",
  {
    sender: Config.NonEmptyString("SIGN_IN_SENDER"),
    sendingDomain: Config.NonEmptyString("SIGN_IN_EMAIL_DOMAIN"),
    zoneId: Config.NonEmptyString("SIGN_IN_EMAIL_ZONE_ID"),
  }
) {}

const ANGLED_ADDRESS = /<(?<address>[^<>]+)>\s*$/u;

export const senderAddress = (sender: string) =>
  (ANGLED_ADDRESS.exec(sender)?.groups?.address ?? sender).trim().toLowerCase();

export const sendsFrom = (sender: string, sendingDomain: string) =>
  senderAddress(sender).endsWith(`@${sendingDomain.trim().toLowerCase()}`);
