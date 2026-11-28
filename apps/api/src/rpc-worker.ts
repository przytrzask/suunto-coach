import * as Cloudflare from "@alchemy.run/cloudflare";
import {
  Auth,
  SignInConfig,
  cloudflareEmailThrottleLayer,
  cloudflareMailerLayer,
  signInLayer,
} from "@rat-stack/auth";
import {
  AnthropicCoachConfig,
  anthropicChatModelLayer,
  anthropicCoachLayer,
} from "@rat-stack/coach-anthropic";
import { CoachChatConfig, CoachingConfig } from "@rat-stack/core";
import { workoutFilesLayer } from "@rat-stack/fit";
import type { PlanRunMessage } from "@rat-stack/plans";
import { failDeadPlan, runQueuedPlan } from "@rat-stack/plans";
import { d1PlanStoreLayer } from "@rat-stack/plans/d1";
import {
  DeadPlanRunsQueue,
  PlanRunsQueue,
  consumePlanRunMessages,
  queuePlanRunsLayer,
} from "@rat-stack/plans/queue";
import { SuuntoConfig, suuntoLayer } from "@rat-stack/suunto";
import { d1SuuntoVaultLayer } from "@rat-stack/suunto/d1";
import type * as Context from "effect/Context";
import * as Aead from "effect/crypto/Aead";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import { FetchHttpClient } from "effect/http";
import * as Layer from "effect/Layer";

import type { BackendServices } from "./backend.js";
import { handleBackend, rpcProjection } from "./backend.js";

export { rpcProjection } from "./backend.js";

const PLAN_RUN_RETRIES = 2;

const crypto = Layer.mergeAll(Aead.layerWebCrypto, Digest.layerWebCrypto).pipe(
  Layer.provideMerge(SecureRandom.layerWebCrypto)
);

const coachLayer = Layer.mergeAll(
  anthropicCoachLayer,
  anthropicChatModelLayer
).pipe(Layer.provide(AnthropicCoachConfig.layer));

const authLayer = signInLayer.pipe(
  Layer.provide(Auth.layer()),
  Layer.provide(
    Layer.mergeAll(cloudflareMailerLayer, cloudflareEmailThrottleLayer)
  ),
  Layer.provide(SignInConfig.layer)
);

const backendLayer = Layer.mergeAll(
  suuntoLayer,
  authLayer,
  queuePlanRunsLayer,
  coachLayer,
  CoachChatConfig.layer,
  CoachingConfig.layer,
  workoutFilesLayer
).pipe(
  Layer.provideMerge(d1PlanStoreLayer),
  Layer.provide(d1SuuntoVaultLayer),
  Layer.provide(SuuntoConfig.layer),
  Layer.provide(FetchHttpClient.layer),
  Layer.provideMerge(crypto)
);

type WorkerServices = BackendServices | CoachingConfig;

const withServices =
  <E, R extends WorkerServices>(
    services: Context.Context<WorkerServices>,
    handle: (message: PlanRunMessage) => Effect.Effect<void, E, R>
  ) =>
  (message: PlanRunMessage) =>
    handle(message).pipe(Effect.provide(services));

const consumePlanRuns = Effect.fn("consumePlanRuns")(function* consumePlanRuns(
  services: Context.Context<WorkerServices>
) {
  const runs = yield* PlanRunsQueue;
  const deadRuns = yield* DeadPlanRunsQueue;

  yield* Cloudflare.Queues.consumeQueueMessages(
    runs,
    { batchSize: 1, deadLetterQueue: deadRuns, maxRetries: PLAN_RUN_RETRIES },
    consumePlanRunMessages(withServices(services, runQueuedPlan))
  );

  yield* Cloudflare.Queues.consumeQueueMessages(
    deadRuns,
    { batchSize: 1 },
    consumePlanRunMessages(withServices(services, failDeadPlan))
  );
});

export default class RpcBackend extends Cloudflare.Workers.RpcWorker<RpcBackend>()(
  "RpcBackend",
  {
    main: import.meta.url,
    observability: {
      enabled: true,
      issues: { enabled: true },
      logs: { enabled: true, invocationLogs: true },
    },
    schema: rpcProjection.group,
    workersDev: false,
  },
  Effect.gen(function* makeBackend() {
    const services = yield* Effect.context<WorkerServices>();

    yield* consumePlanRuns(services);

    return services;
  }).pipe(
    Effect.provide(
      Layer.mergeAll(backendLayer, Cloudflare.Queues.EventSourceLive)
    ),
    Effect.catchTag("TokenSealBroken", (broken) => Effect.die(broken)),
    Effect.tapCause((cause) =>
      Effect.logError("RpcBackend failed to start", cause)
    ),
    Effect.map((services) =>
      Effect.succeed(
        handleBackend(services).pipe(
          Effect.tapCause((cause) =>
            Effect.logError("Backend request failed outside its routes", cause)
          )
        )
      )
    )
  )
) {}
