import * as Cloudflare from "@alchemy.run/cloudflare";
import RpcBackend from "@rat-stack/api/rpc-worker";
import * as Effect from "effect/Effect";

export class Website extends Cloudflare.Website.Foldkit<Website>()(
  "Website",
  Effect.succeed({
    assets: {
      htmlHandling: "drop-trailing-slash",
      runWorkerFirst: ["/rpc", "/rpc/*", "/suunto/*", "/auth/*", "/plans/*"],
    },
    env: { BACKEND: RpcBackend },
    observability: {
      enabled: true,
      issues: { enabled: true },
      logs: { enabled: true, invocationLogs: true },
    },
    rootDir: "../web",
    workersDev: true,
  } satisfies Cloudflare.Website.FoldkitProps)
) {}
