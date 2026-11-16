import * as AnthropicClient from "@effect/ai-anthropic/AnthropicClient";
import * as AnthropicLanguageModel from "@effect/ai-anthropic/AnthropicLanguageModel";
import { Coach, CoachUnavailable } from "@rat-stack/core";
import { PlanDraftSchema } from "@rat-stack/core/contracts";
import { Duration, Effect, Layer } from "effect";
import type { AiError } from "effect/ai/AiError";
import * as LanguageModel from "effect/ai/LanguageModel";
import type { HttpClient } from "effect/http/HttpClient";

import { AnthropicCoachConfig } from "./coach-config.js";
import { COACH_SYSTEM, coachPrompt } from "./prompt.js";

const decodeReasons = new Set([
  "InvalidOutputError",
  "StructuredOutputError",
  "UnsupportedSchemaError",
]);

const transportReasons = new Set(["NetworkError"]);

const failurePhase = (error: AiError) => {
  if (decodeReasons.has(error.reason._tag)) {
    return "decode";
  }

  return transportReasons.has(error.reason._tag) ? "request" : "status";
};

export const coachFailure = (error: AiError) =>
  new CoachUnavailable({ cause: error, phase: failurePhase(error) });

export const anthropicCoachLayer: Layer.Layer<
  Coach,
  never,
  AnthropicCoachConfig | HttpClient
> = Layer.effect(
  Coach,
  Effect.gen(function* makeAnthropicCoach() {
    const config = yield* AnthropicCoachConfig;
    const client = yield* AnthropicClient.make({ apiKey: config.apiKey });

    const model = yield* AnthropicLanguageModel.make({
      config: { max_tokens: config.maxTokens },
      model: config.model,
    }).pipe(Effect.provideService(AnthropicClient.AnthropicClient, client));

    const timeout = Duration.seconds(config.timeoutSeconds);

    return Coach.of({
      draft: (request) =>
        LanguageModel.generateObject({
          objectName: "training_plan",
          prompt: [
            { content: COACH_SYSTEM, role: "system" },
            { content: coachPrompt(request), role: "user" },
          ],
          schema: PlanDraftSchema,
        }).pipe(
          Effect.provideService(LanguageModel.LanguageModel, model),
          Effect.map((response) => response.value),
          Effect.mapError(coachFailure),
          Effect.timeoutOrElse({
            duration: timeout,
            orElse: () =>
              Effect.fail(
                new CoachUnavailable({
                  cause: `no answer within ${config.timeoutSeconds}s`,
                  phase: "request",
                })
              ),
          }),
          Effect.withSpan("AnthropicCoach.draft", {
            attributes: { model: config.model, weeks: request.goal.weeks },
          })
        ),
    });
  })
);
