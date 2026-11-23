import { Dialog } from "@foldkit/ui";
import type { PlanRecord } from "@rat-stack/core/contracts";
import { PlanStatusSchema } from "@rat-stack/core/contracts";
import { Option } from "effect";
import { Update } from "foldkit";
import type { ApplicationInit } from "foldkit/runtime";

import type { ChatMessage } from "./chat/message.js";
import { OutMessage as ChatOutMessage } from "./chat/message.js";
import type { ChatModel } from "./chat/model.js";
import * as Chat from "./chat/update.js";
import type { CoachClient } from "./coach-client.js";
import { LoadPlans, LoadStatus, PollPlan, RequestPlan } from "./command.js";
import { Message } from "./message.js";
import type { CoachMessage } from "./message.js";
import type { CoachModel, CoachPageFlags } from "./model.js";
import { Connection, initialModel } from "./model.js";

type Return = Update.Return<CoachModel, CoachMessage, CoachClient>;

type CoachStep = Update.Step<CoachModel, CoachMessage, CoachClient>;

const foldDisconnectDialogOutMessage = Dialog.OutMessage.match<
  Update.Step<CoachModel, CoachMessage>
>({
  Closed: () => (model) => ({ model }),
  Opened: () => (model) => ({ model }),
});

const disconnectDialogLens = {
  read: (model: CoachModel) => Option.some(model.disconnectDialog),
  toParentMessage: (message: Dialog.Message) =>
    Message.GotDisconnectDialogMessage({ message }),
  write: (model: CoachModel, disconnectDialog: Dialog.Model) => ({
    ...model,
    disconnectDialog,
  }),
};

const foldDisconnectDialog = Update.foldChild({
  ...disconnectDialogLens,
  foldOutMessage: foldDisconnectDialogOutMessage,
  update: Dialog.update,
});

const openDisconnectDialog = Update.foldChildStep({
  ...disconnectDialogLens,
  foldOutMessage: foldDisconnectDialogOutMessage,
  update: Dialog.open,
});

const chatLens = {
  read: (model: CoachModel) => Option.some(model.chat),
  toParentMessage: (message: ChatMessage) =>
    Message.GotChatMessage({ message }),
  write: (model: CoachModel, chat: ChatModel) => ({ ...model, chat }),
};

const foldChat = Update.foldChild({
  ...chatLens,
  foldOutMessage: ChatOutMessage.match<CoachStep>({
    ConfirmedGoal:
      ({ goal }) =>
      (model) => ({ commands: [RequestPlan({ goal })], model }),
    SelectedPlan:
      ({ planId }) =>
      (model) => ({ model: { ...model, selected: Option.some(planId) } }),
  }),
  update: Chat.update,
});

const chatStep = (step: (chat: ChatModel) => Chat.ChatStepReturn): CoachStep =>
  Update.foldChildStep({ ...chatLens, update: step });

const upsert = (
  plans: readonly PlanRecord[],
  record: PlanRecord
): readonly PlanRecord[] =>
  plans.some((plan) => plan.id === record.id)
    ? plans.map((plan) => (plan.id === record.id ? record : plan))
    : [record, ...plans];

const pollWhilePending = (record: PlanRecord) =>
  PlanStatusSchema.guards.Pending(record.status)
    ? [PollPlan({ planId: record.id })]
    : [];

const followPlan = (record: PlanRecord, select: boolean): CoachStep =>
  Update.combine([
    (model: CoachModel): Return => ({
      commands: pollWhilePending(record),
      model: {
        ...model,
        plans: upsert(model.plans, record),
        selected: select ? Option.some(record.id) : model.selected,
      },
    }),
    chatStep((chat) => Chat.planChanged(chat, record)),
  ]);

export const update = (model: CoachModel, message: CoachMessage): Return =>
  Message.match<Return>(message, {
    ClickedDisconnect: () => openDisconnectDialog(model),
    ClickedPlan: ({ planId }) => ({
      model: { ...model, selected: Option.some(planId) },
    }),
    FailedPlans: () => ({ model }),
    FailedPoll: ({ planId }) => ({
      commands: [PollPlan({ planId })],
      model,
    }),
    FailedStatus: () => ({
      model: { ...model, connection: Connection.Unreachable() },
    }),
    GotChatMessage: ({ message: chatMessage }) => foldChat(model, chatMessage),
    GotDisconnectDialogMessage: ({ message: dialogMessage }) =>
      foldDisconnectDialog(model, dialogMessage),
    LoadedPlans: ({ plans }) => ({
      commands: plans.flatMap(pollWhilePending),
      model: {
        ...model,
        plans,
        selected: Option.orElse(model.selected, () =>
          Option.fromNullishOr(plans[0]?.id)
        ),
      },
    }),
    LoadedStatus: ({ connected }) =>
      connected
        ? chatStep(Chat.open)({
            ...model,
            connection: Connection.Connected(),
          })
        : { model: { ...model, connection: Connection.Disconnected() } },
    PolledPlan: ({ record }) => followPlan(record, false)(model),
    RefusedPlan: ({ message: refusal }) =>
      chatStep((chat) => Chat.planRefused(chat, refusal))(model),
    RequestedPlan: ({ record }) => followPlan(record, true)(model),
  });

export const init: ApplicationInit<CoachModel, CoachMessage, CoachPageFlags> = (
  flags
) => ({
  model: initialModel(flags),
});

export const browserInit: ApplicationInit<
  CoachModel,
  CoachMessage,
  CoachPageFlags,
  CoachClient
> = (flags) => ({
  commands: [LoadStatus(), LoadPlans()],
  model: initialModel(flags),
});
