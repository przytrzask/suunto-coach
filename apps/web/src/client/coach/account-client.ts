import { toRpcGroup } from "@rat-stack/capability/rpc-group";
import { accountContracts } from "@rat-stack/core/contracts";
import { Context, Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { RpcClient, RpcSerialization } from "effect/rpc";

const { group } = toRpcGroup(accountContracts);

export const ACCOUNT_RPC_URL = "/rpc/account";

const protocol = RpcClient.layerProtocolHttp({ url: ACCOUNT_RPC_URL }).pipe(
  Layer.provide([FetchHttpClient.layer, RpcSerialization.layerJson])
);

const make = RpcClient.make(group).pipe(Effect.provide(protocol));

export class AccountClient extends Context.Service<
  AccountClient,
  Effect.Success<typeof make>
>()("@rat-stack/web/AccountClient", { make }) {
  static readonly layer = Layer.effect(this, this.make);
}
