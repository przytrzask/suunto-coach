import * as Cloudflare from "@alchemy.run/cloudflare";
import { CoachChatConfig } from "@rat-stack/core";
import { SuuntoConfig, suuntoLayer } from "@rat-stack/suunto";
import { d1SuuntoVaultLayer } from "@rat-stack/suunto/d1";
import * as Aead from "effect/crypto/Aead";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import { FetchHttpClient } from "effect/http";
import * as Layer from "effect/Layer";

import type { BackendServices } from "./backend.js";
import { handleBackend, rpcProjection } from "./backend.js";
import { unconfiguredLayer } from "./unconfigured.js";

export { rpcProjection } from "./backend.js";

const crypto = Layer.mergeAll(Aead.layerWebCrypto, Digest.layerWebCrypto).pipe(
  Layer.provideMerge(SecureRandom.layerWebCrypto)
);

const backendLayer = Layer.mergeAll(
  suuntoLayer,
  unconfiguredLayer,
  CoachChatConfig.layer
).pipe(
  Layer.provide(d1SuuntoVaultLayer),
  Layer.provide(SuuntoConfig.layer),
  Layer.provide(FetchHttpClient.layer),
  Layer.provideMerge(crypto)
);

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
  Effect.context<BackendServices>().pipe(
    Effect.provide(backendLayer),
    Effect.catchTag("TokenSealBroken", (broken) => Effect.die(broken)),
    Effect.map((services) => Effect.succeed(handleBackend(services)))
  )
) {}
