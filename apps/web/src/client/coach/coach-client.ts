import { toRpcGroup } from "@rat-stack/capability/rpc-group";
import { coachingContracts } from "@rat-stack/core/contracts";
import { Context, Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { RpcClient, RpcSerialization } from "effect/rpc";

const { group } = toRpcGroup(coachingContracts);

const protocol = RpcClient.layerProtocolHttp({ url: "/rpc" }).pipe(
  Layer.provide([FetchHttpClient.layer, RpcSerialization.layerJson])
);

const make = RpcClient.make(group).pipe(Effect.provide(protocol));

export class CoachClient extends Context.Service<
  CoachClient,
  Effect.Success<typeof make>
>()("@rat-stack/web/CoachClient", { make }) {
  static readonly layer = Layer.effect(this, this.make);
}
