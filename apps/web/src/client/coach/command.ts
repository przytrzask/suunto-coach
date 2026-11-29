import {
  CheckInSchema,
  EmailSchema,
  PlanIdSchema,
  TrainingGoalSchema,
} from "@rat-stack/core/contracts";
import { Duration, Effect, Schema } from "effect";
import { Command } from "foldkit";

import { AccountClient } from "./account-client.js";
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

export const ReadPlan = Command.define("ReadPlan", {
  args: { planId: PlanIdSchema },
  execute: ({ planId }) =>
    CoachClient.use((client) => client.readPlan({ planId })).pipe(
      Effect.map((record) => Message.PolledPlan({ record })),
      Effect.orElseSucceed(() => Message.FailedRead({ planId }))
    ),
  messages: [Message.PolledPlan, Message.FailedRead],
});

const LINK_UNREACHABLE =
  "The sign-in request did not reach the server. Try again in a moment.";

const NOT_AN_EMAIL = "Enter a full email address, like you@example.com.";

export const LoadAccount = Command.define("LoadAccount", {
  execute: AccountClient.use((client) => client.accountStatus({})).pipe(
    Effect.map((status) => Message.LoadedAccount({ status })),
    Effect.orElseSucceed(() => Message.FailedAccount())
  ),
  messages: [Message.LoadedAccount, Message.FailedAccount],
});

export const RequestSignInLink = Command.define("RequestSignInLink", {
  args: { email: Schema.String },
  execute: ({ email }) =>
    Schema.decodeEffect(EmailSchema)(email).pipe(
      Effect.flatMap((address) =>
        AccountClient.use((client) =>
          client.requestSignInLink({ email: address })
        ).pipe(
          Effect.map(({ expiresInMinutes }) =>
            Message.SentLink({ email: address, expiresInMinutes })
          ),
          Effect.catchTags({
            SignInThrottled: (refusal) =>
              Effect.succeed(Message.RefusedLink({ message: refusal.message })),
            SignInUnavailable: (refusal) =>
              Effect.succeed(Message.RefusedLink({ message: refusal.message })),
          }),
          Effect.orElseSucceed(() =>
            Message.RefusedLink({ message: LINK_UNREACHABLE })
          )
        )
      ),
      Effect.catchTag("SchemaError", () =>
        Effect.succeed(Message.RefusedLink({ message: NOT_AN_EMAIL }))
      )
    ),
  messages: [Message.SentLink, Message.RefusedLink],
});

const ACTIVATE_UNREACHABLE =
  "Starting the plan did not reach the coach. Try again in a moment.";

export const ActivatePlan = Command.define("ActivatePlan", {
  args: { planId: PlanIdSchema },
  execute: ({ planId }) =>
    CoachClient.use((client) => client.activatePlan({ planId })).pipe(
      Effect.map((record) => Message.ActivatedPlan({ record })),
      Effect.catchTags({
        PlanNotReady: (refusal) =>
          Effect.succeed(
            Message.RefusedActivation({ message: refusal.message, planId })
          ),
        PlanStoreUnavailable: (refusal) =>
          Effect.succeed(
            Message.RefusedActivation({ message: refusal.message, planId })
          ),
        UnknownPlan: (refusal) =>
          Effect.succeed(
            Message.RefusedActivation({ message: refusal.message, planId })
          ),
      }),
      Effect.orElseSucceed(() =>
        Message.RefusedActivation({ message: ACTIVATE_UNREACHABLE, planId })
      )
    ),
  messages: [Message.ActivatedPlan, Message.RefusedActivation],
});

const BLOCK_UNREACHABLE =
  "The request for the next block did not reach the coach. Try again in a moment.";

export const RequestNextBlock = Command.define("RequestNextBlock", {
  args: { checkIn: CheckInSchema, planId: PlanIdSchema },
  execute: ({ checkIn, planId }) =>
    CoachClient.use((client) =>
      client.requestNextBlock({ checkIn, planId })
    ).pipe(
      Effect.map((record) => Message.RequestedBlock({ record })),
      Effect.catchTags({
        NoBlockLeft: (refusal) =>
          Effect.succeed(Message.RefusedBlock({ message: refusal.message })),
        PlanNotActive: (refusal) =>
          Effect.succeed(Message.RefusedBlock({ message: refusal.message })),
        PlanNotReady: (refusal) =>
          Effect.succeed(Message.RefusedBlock({ message: refusal.message })),
        PlanStoreUnavailable: (refusal) =>
          Effect.succeed(Message.RefusedBlock({ message: refusal.message })),
        SuuntoNotConnected: (refusal) =>
          Effect.succeed(Message.RefusedBlock({ message: refusal.message })),
        UnknownPlan: (refusal) =>
          Effect.succeed(Message.RefusedBlock({ message: refusal.message })),
      }),
      Effect.orElseSucceed(() =>
        Message.RefusedBlock({ message: BLOCK_UNREACHABLE })
      )
    ),
  messages: [Message.RequestedBlock, Message.RefusedBlock],
});

export const LoadProgress = Command.define("LoadProgress", {
  args: { planId: PlanIdSchema },
  execute: ({ planId }) =>
    CoachClient.use((client) => client.planProgress({ planId })).pipe(
      Effect.map((progress) => Message.LoadedProgress({ planId, progress })),
      Effect.orElseSucceed(() => Message.FailedProgress({ planId }))
    ),
  messages: [Message.LoadedProgress, Message.FailedProgress],
});
