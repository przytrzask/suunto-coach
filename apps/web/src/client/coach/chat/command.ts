import { CoachTurnInputSchema } from "@rat-stack/core/contracts";
import { Effect } from "effect";
import { Command, Dom } from "foldkit";

import { CoachClient } from "../coach-client.js";
import { Message } from "./message.js";
import { COMPOSER_ID } from "./model.js";

export const SendTurn = Command.define("SendTurn", {
  args: { input: CoachTurnInputSchema },
  execute: ({ input }) =>
    CoachClient.use((client) => client.coachTurn(input)).pipe(
      Effect.map((reply) => Message.ReceivedReply({ reply })),
      Effect.catchTags({
        ChatLimitReached: () =>
          Effect.succeed(Message.FailedTurn({ reason: "limit" })),
        CoachUnavailable: ({ phase }) =>
          Effect.succeed(
            Message.FailedTurn({
              reason: phase === "timeout" ? "timeout" : "unavailable",
            })
          ),
        SuuntoNotConnected: () =>
          Effect.succeed(Message.FailedTurn({ reason: "notConnected" })),
      }),
      Effect.orElseSucceed(() => Message.FailedTurn({ reason: "unavailable" }))
    ),
  messages: [Message.ReceivedReply, Message.FailedTurn],
});

export const FocusComposer = Command.define("FocusComposer", {
  execute: Dom.focus(`#${COMPOSER_ID}`).pipe(
    Effect.ignore,
    Effect.as(Message.FocusedComposer())
  ),
  messages: [Message.FocusedComposer],
});
