import { Context, Effect, Layer, Predicate, Schema } from "effect";

import type { BackendFetch } from "./rpc.js";
import { WebsiteBindingError } from "./website-binding-error.js";

const WebsiteEnvironment = Schema.Struct({
  BACKEND: Schema.declare<{ readonly fetch: BackendFetch }>(
    (input): input is { readonly fetch: BackendFetch } =>
      Predicate.isObject(input) &&
      Predicate.hasProperty(input, "fetch") &&
      Predicate.isFunction(input.fetch)
  ),
});

const runtimeEnvironment = Effect.tryPromise({
  catch: (cause) =>
    new WebsiteBindingError({
      cause,
      message: "Website bindings require the Cloudflare Worker runtime",
    }),
  try: () => import("cloudflare:workers"),
}).pipe(
  Effect.flatMap(({ env }) => Schema.decodeEffect(WebsiteEnvironment)(env)),
  Effect.mapError(
    (cause) =>
      new WebsiteBindingError({
        cause,
        message: "Website requires the BACKEND service binding",
      })
  )
);

export class WebsiteBindings extends Context.Service<
  WebsiteBindings,
  {
    readonly forward: (
      request: Request
    ) => Effect.Effect<Response, WebsiteBindingError>;
  }
>()("@rat-stack/web/WebsiteBindings", {
  make: Effect.succeed({
    forward: Effect.fn("WebsiteBindings.forward")(function* forward(
      request: Request
    ) {
      const bindings = yield* runtimeEnvironment;

      return yield* Effect.tryPromise({
        catch: (cause) =>
          new WebsiteBindingError({
            cause,
            message:
              "RpcBackend forwarding failed; inspect the private service binding",
          }),
        try: () => bindings.BACKEND.fetch(request),
      });
    }),
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
