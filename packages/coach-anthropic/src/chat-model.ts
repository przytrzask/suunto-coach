import * as AnthropicClient from "@effect/ai-anthropic/AnthropicClient";
import * as AnthropicLanguageModel from "@effect/ai-anthropic/AnthropicLanguageModel";
import { Effect, Layer } from "effect";
import { LanguageModel } from "effect/ai/LanguageModel";
import type { HttpClient } from "effect/http/HttpClient";

import { AnthropicCoachConfig } from "./coach-config.js";

export const anthropicChatModelLayer: Layer.Layer<
  LanguageModel,
  never,
  AnthropicCoachConfig | HttpClient
> = Layer.effect(
  LanguageModel,
  Effect.gen(function* makeAnthropicModel() {
    const config = yield* AnthropicCoachConfig;
    const client = yield* AnthropicClient.make({ apiKey: config.apiKey });

    return yield* AnthropicLanguageModel.make({
      config: { max_tokens: config.maxTokens },
      model: config.model,
    }).pipe(Effect.provideService(AnthropicClient.AnthropicClient, client));
  })
);
