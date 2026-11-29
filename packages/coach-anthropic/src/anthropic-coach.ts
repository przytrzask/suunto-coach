import { Coach, CoachUnavailable, coachFailure } from "@rat-stack/core";
import {
  WireBlockDraftSchema,
  WirePlanDraftSchema,
  blockFromWire,
  draftFromWire,
} from "@rat-stack/core/contracts";
import { Duration, Effect, Layer } from "effect";
import * as LanguageModel from "effect/ai/LanguageModel";
import type { HttpClient } from "effect/http/HttpClient";

import { anthropicChatModelLayer } from "./chat-model.js";
import { AnthropicCoachConfig } from "./coach-config.js";
import {
  BLOCK_SYSTEM,
  COACH_SYSTEM,
  blockPrompt,
  coachPrompt,
} from "./prompt.js";

export const anthropicCoachLayer: Layer.Layer<
  Coach,
  never,
  AnthropicCoachConfig | HttpClient
> = Layer.effect(
  Coach,
  Effect.gen(function* makeAnthropicCoach() {
    const config = yield* AnthropicCoachConfig;
    const model = yield* LanguageModel.LanguageModel;

    const timeout = Duration.seconds(config.timeoutSeconds);

    const bounded = <A, R>(
      ask: Effect.Effect<A, CoachUnavailable, R>,
      span: string,
      weeks: number
    ) =>
      ask.pipe(
        Effect.timeoutOrElse({
          duration: timeout,
          orElse: () =>
            Effect.fail(
              new CoachUnavailable({
                cause: `no answer within ${config.timeoutSeconds}s`,
                phase: "timeout",
              })
            ),
        }),
        Effect.withSpan(span, {
          attributes: { model: config.model, weeks },
        })
      );

    return Coach.of({
      detailBlock: (request) =>
        bounded(
          LanguageModel.generateObject({
            objectName: "training_block",
            prompt: [
              { content: BLOCK_SYSTEM, role: "system" },
              { content: blockPrompt(request), role: "user" },
            ],
            schema: WireBlockDraftSchema,
          }).pipe(
            Effect.provideService(LanguageModel.LanguageModel, model),
            Effect.map((response) => blockFromWire(response.value)),
            Effect.mapError(coachFailure)
          ),
          "AnthropicCoach.detailBlock",
          request.block.toWeek - request.block.fromWeek + 1
        ),
      draft: (request) =>
        LanguageModel.generateObject({
          objectName: "training_plan",
          prompt: [
            { content: COACH_SYSTEM, role: "system" },
            { content: coachPrompt(request), role: "user" },
          ],
          schema: WirePlanDraftSchema,
        }).pipe(
          Effect.provideService(LanguageModel.LanguageModel, model),
          Effect.map((response) => draftFromWire(response.value)),
          Effect.mapError(coachFailure),
          Effect.timeoutOrElse({
            duration: timeout,
            orElse: () =>
              Effect.fail(
                new CoachUnavailable({
                  cause: `no answer within ${config.timeoutSeconds}s`,
                  phase: "timeout",
                })
              ),
          }),
          Effect.withSpan("AnthropicCoach.draft", {
            attributes: { model: config.model, weeks: request.goal.weeks },
          })
        ),
    });
  })
).pipe(Layer.provide(anthropicChatModelLayer));
