import { BetterAuth, Memory } from "@alchemy.run/better-auth";
import type { BetterAuthProps, Database } from "@alchemy.run/better-auth";
import { CloudflareD1 } from "@alchemy.run/better-auth/CloudflareD1";
import { APIError } from "better-auth/api";
import { Effect, Layer, Schema } from "effect";
import * as Digest from "effect/crypto/Digest";

import { AuthDatabase } from "./auth-database.js";
import { authOptionsFor } from "./auth-options.js";
import type { MagicLinkRequest } from "./auth-options.js";
import { AuthService } from "./auth-service.js";
import { EmailThrottle } from "./email-throttle.js";
import { EmailThrottled } from "./email-throttled.js";
import { Mailer } from "./mailer.js";
import { SignInConfig } from "./sign-in-config.js";

export { authOptionsFor } from "./auth-options.js";

export type { AuthInstance, AuthOptions } from "./auth-options.js";

export interface AuthLayerOptions {
  readonly id?: string;
  readonly secret?: BetterAuthProps["secret"];
}

const MagicLinkMetadataSchema = Schema.Struct({
  verifyUrl: Schema.String.check(
    Schema.makeFilter((input) => URL.canParse(input), {
      description: "an absolute URL",
    })
  ),
});

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export const emailKey = (email: string) =>
  Digest.Digest.use((digest) =>
    digest.digestHex(
      Digest.sha256,
      new TextEncoder().encode(normalizeEmail(email))
    )
  );

const deliver = Effect.fnUntraced(function* deliver(request: MagicLinkRequest) {
  const { linkMinutes } = yield* SignInConfig;

  const { verifyUrl } = yield* Schema.decodeUnknownEffect(
    MagicLinkMetadataSchema
  )(request.metadata).pipe(Effect.orDie);

  const allowed = yield* (yield* EmailThrottle).allow(
    yield* emailKey(request.email)
  );

  if (!allowed) {
    return yield* new EmailThrottled();
  }

  const link = new URL(verifyUrl);
  link.searchParams.set("token", request.token);

  return yield* (yield* Mailer).sendSignInLink({
    expiresInMinutes: linkMinutes,
    link: link.toString(),
    to: normalizeEmail(request.email),
  });
});

const make = <R>(
  database: Layer.Layer<Database, never, R>,
  options: AuthLayerOptions
) =>
  Layer.effect(
    AuthService,
    Effect.gen(function* makeAuth() {
      const config = yield* SignInConfig;

      const context = yield* Effect.context<
        Digest.Digest | EmailThrottle | Mailer | SignInConfig
      >();

      const sendMagicLink = (request: MagicLinkRequest) =>
        Effect.runPromiseWith(context)(
          deliver(request).pipe(
            Effect.catchTag("EmailThrottled", () =>
              Effect.die(
                new APIError("TOO_MANY_REQUESTS", {
                  message: "Too many sign-in links for this email.",
                })
              )
            ),
            Effect.orDie
          )
        );

      const base = authOptionsFor({
        linkMinutes: config.linkMinutes,
        sendMagicLink,
        sessionDays: config.sessionDays,
      });

      const withId =
        options.id === undefined ? base : { ...base, id: options.id };

      const configured =
        options.secret === undefined
          ? withId
          : { ...withId, secret: options.secret };

      return yield* BetterAuth(configured).pipe(Effect.provide(database));
    })
  );

// @effect-diagnostics-next-line leakingRequirements:off -- Better Auth methods intentionally retain per-request RuntimeContext requirements.
export class Auth extends AuthService {
  static layer(options: AuthLayerOptions = {}) {
    return Layer.unwrap(
      Effect.gen(function* buildAuthLayer() {
        const database = yield* AuthDatabase;

        return make(CloudflareD1(database), options);
      })
    );
  }

  static memoryLayer(secret: string) {
    return make(Memory(), { secret });
  }
}
