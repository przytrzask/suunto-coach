import * as Cloudflare from "@alchemy.run/cloudflare";
import { Config, Effect } from "effect";

export const SignInSendingDomain = Effect.gen(
  function* declareSignInSendingDomain() {
    const name = yield* Config.NonEmptyString("SIGN_IN_EMAIL_DOMAIN");
    const zoneId = yield* Config.NonEmptyString("SIGN_IN_EMAIL_ZONE_ID");

    return yield* Cloudflare.Email.SendingSubdomain("SignInSendingDomain", {
      name,
      previewEnabled: false,
      zoneId,
    });
  }
);
