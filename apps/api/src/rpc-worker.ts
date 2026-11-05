import * as Cloudflare from "@alchemy.run/cloudflare";
import { toRpc } from "@rat-stack/capability/rpc";
import { coachingCapabilities } from "@rat-stack/core";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { RpcSerialization, RpcServer } from "effect/rpc";

import { unconfiguredLayer } from "./unconfigured.js";

export const rpcProjection = toRpc(coachingCapabilities);

export default class RpcBackend extends Cloudflare.Workers.RpcWorker<RpcBackend>()(
  "RpcBackend",
  {
    main: import.meta.url,
    schema: rpcProjection.group,
    workersDev: false,
  },
  Effect.succeed(
    RpcServer.toHttpEffect(rpcProjection.group).pipe(
      Effect.provide(
        Layer.mergeAll(rpcProjection.layer, RpcSerialization.layerJson).pipe(
          Layer.provide(unconfiguredLayer)
        )
      )
    )
  )
) {}
