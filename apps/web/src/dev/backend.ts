import type { BackendServices } from "@rat-stack/api/backend";
import { handleBackend } from "@rat-stack/api/backend";
import {
  Auth,
  EmailThrottle,
  EMAIL_LIMIT_PERIOD_SECONDS,
  SignInConfig,
  signInLayer,
} from "@rat-stack/auth";
import {
  AnthropicCoachConfig,
  anthropicChatModelLayer,
  anthropicCoachLayer,
} from "@rat-stack/coach-anthropic";
import {
  CoachChatConfig,
  CoachingConfig,
  localPlanRunsLayer,
  memoryPlanStoreLayer,
} from "@rat-stack/core";
import { workoutFilesLayer } from "@rat-stack/fit";
import * as RuntimeContext from "alchemy/RuntimeContext";
import { Config, Effect, Layer, Option } from "effect";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import {
  FetchHttpClient,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";

import type { BackendFetch } from "../server/rpc.js";
import { AnthropicKeyMissing } from "./anthropic-key-missing.js";
import {
  DEV_SIGN_IN_LINK_PATH,
  DevSignInLinks,
  devMailerLayer,
} from "./dev-mailer.js";
import {
  DevSuunto,
  devSuuntoLinkLayer,
  devTrainingHistoryLayer,
} from "./fakes.js";

const DEV_AUTH_SECRET = "development-only-secret-for-the-memory-auth-store";

const requireAnthropicKey = Layer.effectDiscard(
  Config.option(Config.Redacted("ANTHROPIC_API_KEY")).pipe(
    Effect.orDie,
    Effect.flatMap((key) =>
      Option.isSome(key) ? Effect.void : Effect.die(new AnthropicKeyMissing())
    )
  )
);

const coachLayer = Layer.mergeAll(
  anthropicCoachLayer,
  anthropicChatModelLayer
).pipe(
  Layer.provide(AnthropicCoachConfig.layer),
  Layer.provide(FetchHttpClient.layer),
  Layer.provide(requireAnthropicKey),
  Layer.orDie
);

const emailThrottleLayer = Layer.unwrap(
  Effect.gen(function* makeEmailThrottle() {
    const { emailLimit } = yield* SignInConfig;

    return EmailThrottle.memoryLayer(emailLimit, EMAIL_LIMIT_PERIOD_SECONDS);
  })
);

const signIn = signInLayer.pipe(
  Layer.provideMerge(Auth.memoryLayer(DEV_AUTH_SECRET)),
  Layer.provide(emailThrottleLayer),
  Layer.provideMerge(devMailerLayer),
  Layer.provideMerge(SignInConfig.layer),
  Layer.provide(RuntimeContext.RuntimeContext.phantom),
  Layer.orDie
);

const adapters = Layer.mergeAll(
  memoryPlanStoreLayer,
  devTrainingHistoryLayer,
  devSuuntoLinkLayer,
  coachLayer,
  signIn,
  workoutFilesLayer
).pipe(Layer.provideMerge(DevSuunto.layer));

const services = localPlanRunsLayer.pipe(
  Layer.provideMerge(adapters),
  Layer.provideMerge(CoachChatConfig.layer),
  Layer.provide(CoachingConfig.layer),
  Layer.provideMerge(Digest.layerWebCrypto),
  Layer.provideMerge(SecureRandom.layerWebCrypto)
);

const devLinkRoute = Layer.unwrap(
  Effect.gen(function* makeDevLinkRoute() {
    const links = yield* DevSignInLinks;

    return HttpRouter.add(
      "GET",
      DEV_SIGN_IN_LINK_PATH,
      Effect.gen(function* devSignInLink() {
        const request = yield* HttpServerRequest.HttpServerRequest;

        const email =
          new URL(request.url, "http://dev.test").searchParams.get("email") ??
          "";

        const link = yield* links.latest(email);

        return Option.match(link, {
          onNone: () =>
            HttpServerResponse.text("No sign-in link was sent to that email.", {
              status: 404,
            }),
          onSome: (found) => HttpServerResponse.text(found),
        });
      })
    );
  })
);

const backendRoutes = Layer.unwrap(
  Effect.gen(function* makeBackendRoutes() {
    const context = yield* Effect.context<BackendServices>();

    return HttpRouter.add("*", "/*", handleBackend(context));
  })
);

const { handler } = HttpRouter.toWebHandler(
  Layer.mergeAll(devLinkRoute, backendRoutes).pipe(Layer.provide(services)),
  { disableLogger: true }
);

export const backend: BackendFetch = handler;
