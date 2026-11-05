import { toRpc } from "@rat-stack/capability/rpc";
import {
  CoachingConfig,
  CurrentAthlete,
  coachingCapabilities,
  localPlanRunsLayer,
  memoryPlanStoreLayer,
} from "@rat-stack/core";
import { AthleteIdSchema } from "@rat-stack/core/contracts";
import { Effect, Layer, Ref, Schema } from "effect";
import * as SecureRandom from "effect/crypto/SecureRandom";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { RpcSerialization, RpcServer } from "effect/rpc";

import type { BackendFetch } from "../server/rpc.js";
import { DevSuunto, devCoachLayer, devTrainingHistoryLayer } from "./fakes.js";

const coaching = toRpc(coachingCapabilities);

const devAthlete = Layer.succeed(
  CurrentAthlete,
  Schema.decodeSync(AthleteIdSchema)("dev-athlete")
);

const adapters = Layer.mergeAll(
  memoryPlanStoreLayer,
  devTrainingHistoryLayer,
  devCoachLayer
).pipe(Layer.provideMerge(DevSuunto.layer));

const services = localPlanRunsLayer.pipe(
  Layer.provideMerge(adapters),
  Layer.provideMerge(devAthlete),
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

    return HttpRouter.add(
      "GET",
      "/suunto/connect",
      Ref.set(connected, true).pipe(Effect.as(HttpServerResponse.redirect("/")))
    );
  })
);

const { handler } = HttpRouter.toWebHandler(
  Layer.mergeAll(rpcRoutes, connectRoute).pipe(Layer.provide(services)),
  { disableLogger: true }
);

export const backend: BackendFetch = handler;
