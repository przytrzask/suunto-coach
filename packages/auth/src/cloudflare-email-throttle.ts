import * as Cloudflare from "@alchemy.run/cloudflare";
import * as RuntimeContext from "alchemy/RuntimeContext";
import { Effect, Layer } from "effect";

import { EmailThrottle, EmailThrottleUnavailable } from "./email-throttle.js";
import { SignInConfig } from "./sign-in-config.js";

export const SIGN_IN_EMAIL_LIMIT_NAMESPACE = 4201;

export const EMAIL_THROTTLE_BINDING = "SIGN_IN_EMAIL_THROTTLE";

export const cloudflareEmailThrottleLayer = Layer.effect(
  EmailThrottle,
  Effect.gen(function* makeCloudflareEmailThrottle() {
    const { emailLimit } = yield* SignInConfig;

    const limiter = yield* Cloudflare.RateLimit(EMAIL_THROTTLE_BINDING, {
      namespaceId: SIGN_IN_EMAIL_LIMIT_NAMESPACE,
      simple: { limit: emailLimit, period: 60 },
    });

    return EmailThrottle.of({
      allow: (emailKey) =>
        limiter.limit({ key: emailKey }).pipe(
          Effect.map(({ success }) => success),
          Effect.provide(RuntimeContext.RuntimeContext.phantom),
          Effect.mapError(
            (cause) =>
              new EmailThrottleUnavailable({
                cause,
                message: "The Cloudflare rate limit could not be checked.",
              })
          )
        ),
    });
  })
).pipe(Layer.provide(Cloudflare.Workers.RateLimitBinding));
