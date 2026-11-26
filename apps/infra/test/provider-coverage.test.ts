import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { AuthProviders, Stage } from "alchemy";
import { AlchemyContextLive } from "alchemy/AlchemyContext";
import { tryFindProviderRegistrationByType } from "alchemy/Provider";
import { ConfigProvider, Effect, Layer, Option } from "effect";
import * as HttpClient from "effect/http/HttpClient";

import stack from "../alchemy.run.js";

const services = Layer.mergeAll(
  AlchemyContextLive.pipe(Layer.provideMerge(NodeServices.layer)),
  Layer.succeed(Stage, "prod"),
  Layer.succeed(AuthProviders, {}),
  ConfigProvider.layer(
    ConfigProvider.fromUnknown({
      ANTHROPIC_API_KEY: "provider-coverage-key",
      SIGN_IN_EMAIL_DOMAIN: "mail.coach.test",
      SIGN_IN_EMAIL_ZONE_ID: "provider-coverage-zone",
      SIGN_IN_SENDER: "Suunto Coach <login@mail.coach.test>",
      SUUNTO_TOKEN_KEY: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    })
  ),
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make(() =>
      Effect.die("provider-coverage-must-not-call-cloud-api")
    )
  )
);

it.effect(
  "compiles the Stack without cloud calls and provides every declared resource type",
  () =>
    Effect.gen(function* checkStackProviders() {
      const compiled = yield* stack.pipe(Effect.provide(services));
      const resources = Object.values(compiled.resources);

      expect(resources.map((resource) => resource.FQN)).toEqual(
        expect.arrayContaining([
          "RpcBackend",
          "plans-d1",
          "plan-runs",
          "plan-runs-dead",
          "RpcBackend/plan-runsConsumer",
          "RpcBackend/plan-runs-deadConsumer",
        ])
      );

      for (const resource of resources) {
        const provider = yield* tryFindProviderRegistrationByType(
          resource.Type
        ).pipe(Effect.provideContext(compiled.services));

        expect(
          Option.isSome(provider),
          `${resource.FQN}: provider missing for ${resource.Type}`
        ).toBe(true);
      }
    })
);
