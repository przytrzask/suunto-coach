import { implement } from "@rat-stack/capability/implement";
import { DateTime, Duration, Effect } from "effect";
import { LanguageModel, Prompt } from "effect/ai";

import { coachTurnContract } from "../contracts.js";
import { CoachChatConfig } from "./chat-config.js";
import { toPrompt } from "./chat-prompt.js";
import { coachTools } from "./chat-tools.js";
import type { CoachTurnInput } from "./chat.js";
import { CoachReplySchema, athleteMessages } from "./chat.js";
import { coachFailure } from "./coach-failure.js";
import {
  ChatLimitReached,
  CoachUnavailable,
  SuuntoNotConnected,
} from "./errors.js";
import { CurrentAthlete, TrainingHistory } from "./ports.js";

const toolFailure = (cause: unknown) =>
  new CoachUnavailable({ cause, phase: "request" });

export const runTurn = Effect.fn("runTurn")(
  function* runTurn(input: CoachTurnInput) {
    const config = yield* CoachChatConfig;
    const limit = config.maxMessages;

    if (athleteMessages(input) > limit) {
      return yield* new ChatLimitReached({ limit });
    }

    const today = DateTime.formatIsoDateUtc(yield* DateTime.now);
    let prompt = toPrompt(input, today);

    for (let step = 1; step < config.maxSteps; step += 1) {
      const response = yield* LanguageModel.generateText({
        prompt,
        toolkit: coachTools.toolkit,
      });

      if (response.finishReason !== "tool-calls") {
        break;
      }

      prompt = Prompt.concat(
        prompt,
        Prompt.fromResponseParts(response.content)
      );
    }

    const { value } = yield* LanguageModel.generateObject({
      objectName: "coach_reply",
      prompt,
      schema: CoachReplySchema,
    });

    return value;
  },
  (effect, input) =>
    Effect.gen(function* boundTurn() {
      const config = yield* CoachChatConfig;

      return yield* effect.pipe(
        Effect.provide(coachTools.layer),
        Effect.catchTags({
          AiError: (error) => Effect.fail(coachFailure(error)),
          PlanStoreUnavailable: (error) => Effect.fail(toolFailure(error)),
          TrainingHistoryUnavailable: (error) =>
            Effect.fail(toolFailure(error)),
        }),
        Effect.timeoutOrElse({
          duration: Duration.seconds(config.turnTimeoutSeconds),
          orElse: () =>
            Effect.fail(
              new CoachUnavailable({
                cause: `no reply within ${config.turnTimeoutSeconds}s`,
                phase: "timeout",
              })
            ),
        }),
        Effect.tapError((error) =>
          Effect.logWarning("Coach turn failed").pipe(
            Effect.annotateLogs({
              failure: error._tag,
              phase: "phase" in error ? error.phase : "none",
            })
          )
        ),
        Effect.annotateLogs({ entries: input.transcript.length })
      );
    })
);

export const coachTurn = implement(coachTurnContract, (input) =>
  Effect.gen(function* handleCoachTurn() {
    const athlete = yield* CurrentAthlete;

    if (!(yield* (yield* TrainingHistory).connected(athlete))) {
      return yield* new SuuntoNotConnected();
    }

    return yield* runTurn(input);
  })
);
