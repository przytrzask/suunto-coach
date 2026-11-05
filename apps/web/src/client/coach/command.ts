import { PlanIdSchema, TrainingGoalSchema } from "@rat-stack/core/contracts";
import { Duration, Effect, Schema } from "effect";
import { Command } from "foldkit";

import { CoachClient } from "./coach-client.js";
import { Message } from "./message.js";

export const POLL_INTERVAL = Duration.seconds(2);

const UNREACHABLE =
  "The plan request did not reach the coach. Try again in a moment.";

export const LoadStatus = Command.define("LoadStatus", {
  execute: CoachClient.use((client) => client.suuntoStatus({})).pipe(
    Effect.map(({ connected }) => Message.LoadedStatus({ connected })),
    Effect.orElseSucceed(() => Message.FailedStatus())
  ),
  messages: [Message.LoadedStatus, Message.FailedStatus],
});

export const LoadPlans = Command.define("LoadPlans", {
  execute: CoachClient.use((client) => client.listPlans({})).pipe(
    Effect.map((plans) => Message.LoadedPlans({ plans })),
    Effect.orElseSucceed(() => Message.FailedPlans())
  ),
  messages: [Message.LoadedPlans, Message.FailedPlans],
});

export const RequestPlan = Command.define("RequestPlan", {
  args: { goal: TrainingGoalSchema },
  execute: ({ goal }) =>
    CoachClient.use((client) => client.requestPlan(goal)).pipe(
      Effect.map((record) => Message.RequestedPlan({ record })),
      Effect.catchTags({
        PlanStoreUnavailable: (refusal) =>
          Effect.succeed(Message.RefusedPlan({ message: refusal.message })),
        SuuntoNotConnected: (refusal) =>
          Effect.succeed(Message.RefusedPlan({ message: refusal.message })),
      }),
      Effect.orElseSucceed(() => Message.RefusedPlan({ message: UNREACHABLE }))
    ),
  messages: [Message.RequestedPlan, Message.RefusedPlan],
});

export const PollPlan = Command.define("PollPlan", {
  args: { planId: PlanIdSchema },
  execute: ({ planId }) =>
    Effect.sleep(POLL_INTERVAL).pipe(
      Effect.andThen(CoachClient.use((client) => client.readPlan({ planId }))),
      Effect.map((record) => Message.PolledPlan({ record })),
      Effect.orElseSucceed(() => Message.FailedPoll({ planId }))
    ),
  messages: [Message.PolledPlan, Message.FailedPoll],
});

export const decodeGoal = Schema.decodeUnknownOption(TrainingGoalSchema);
