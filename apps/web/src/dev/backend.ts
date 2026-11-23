import { toRpc } from "@rat-stack/capability/rpc";
import {
  AnthropicCoachConfig,
  anthropicChatModelLayer,
  anthropicCoachLayer,
} from "@rat-stack/coach-anthropic";
import {
  CoachChatConfig,
  CoachingConfig,
  CurrentAthlete,
  coachingCapabilities,
  localPlanRunsLayer,
  memoryPlanStoreLayer,
} from "@rat-stack/core";
import { AthleteIdSchema } from "@rat-stack/core/contracts";
import { Config, Effect, Layer, Option, Ref, Schema } from "effect";
import * as SecureRandom from "effect/crypto/SecureRandom";
import { FetchHttpClient, HttpRouter, HttpServerResponse } from "effect/http";
import { RpcSerialization, RpcServer } from "effect/rpc";

import type { BackendFetch } from "../server/rpc.js";
import {
  DevSuunto,
  devChatModelWithoutKeyLayer,
  devCoachLayer,
  devTrainingHistoryLayer,
} from "./fakes.js";

const coaching = toRpc(coachingCapabilities);

const devAthlete = Layer.succeed(
  CurrentAthlete,
  Schema.decodeSync(AthleteIdSchema)("dev-athlete")
);

const coachLayer = Layer.unwrap(
  Config.option(Config.Redacted("ANTHROPIC_API_KEY")).pipe(
    Effect.map((key) =>
      Option.isSome(key)
        ? Layer.mergeAll(anthropicCoachLayer, anthropicChatModelLayer).pipe(
            Layer.provide(AnthropicCoachConfig.layer),
            Layer.provide(FetchHttpClient.layer)
          )
        : Layer.mergeAll(devCoachLayer, devChatModelWithoutKeyLayer)
    ),
    Effect.orDie
  )
);

const adapters = Layer.mergeAll(
  memoryPlanStoreLayer,
  devTrainingHistoryLayer,
  coachLayer
).pipe(Layer.provideMerge(DevSuunto.layer));

const services = localPlanRunsLayer.pipe(
  Layer.provideMerge(adapters),
  Layer.provideMerge(devAthlete),
  Layer.provideMerge(CoachChatConfig.layer),
  Layer.provide(CoachingConfig.layer),
  Layer.provide(SecureRandom.layerWebCrypto)
);

const rpcRoutes = RpcServer.layerHttp({
  group: coaching.group,
  path: "/rpc",
  protocol: "http",
}).pipe(
  Layer.provide(coaching.layer),
  Layer.provide(RpcSerialization.layerJson)
);

const connectRoute = Layer.unwrap(
  Effect.gen(function* makeConnectRoute() {
    const { connected } = yield* DevSuunto;

    return Layer.mergeAll(
      HttpRouter.add(
        "GET",
        "/suunto/connect",
        Ref.set(connected, true).pipe(
          Effect.as(HttpServerResponse.redirect("/?suunto=connected"))
        )
      ),
      HttpRouter.add(
        "POST",
        "/suunto/disconnect",
        Ref.set(connected, false).pipe(
          Effect.as(HttpServerResponse.redirect("/?suunto=disconnected"))
        )
      )
    );
  })
);

const { handler } = HttpRouter.toWebHandler(
  Layer.mergeAll(rpcRoutes, connectRoute).pipe(Layer.provide(services)),
  { disableLogger: true }
);

export const backend: BackendFetch = handler;
