import { Dialog } from "@foldkit/ui";
import type {
  AccountStatus,
  PlanId,
  PlanRecord,
} from "@rat-stack/core/contracts";
import {
  AccountStatusSchema,
  PlanStatusSchema,
  blockInProgress,
} from "@rat-stack/core/contracts";
import { Option } from "effect";
import { Update } from "foldkit";
import type { ApplicationInit } from "foldkit/runtime";

import type { AccountClient } from "./account-client.js";
import type { ChatMessage } from "./chat/message.js";
import { OutMessage as ChatOutMessage } from "./chat/message.js";
import type { ChatModel } from "./chat/model.js";
import { Turn } from "./chat/model.js";
import * as Chat from "./chat/update.js";
import type { CoachClient } from "./coach-client.js";
import {
  ActivatePlan,
  LoadProgress,
  RequestNextBlock,
  LoadAccount,
  LoadPlans,
  LoadStatus,
  PollPlan,
  ReadPlan,
  RequestPlan,
  RequestSignInLink,
} from "./command.js";
import { Message } from "./message.js";
import type { CoachMessage } from "./message.js";
import type { CoachModel, CoachPageFlags } from "./model.js";
import {
  Account,
  Activation,
  Connection,
  Pane,
  initialModel,
  signedOut,
} from "./model.js";

export type CoachResources = AccountClient | CoachClient;

type Return = Update.Return<CoachModel, CoachMessage, CoachResources>;

type CoachStep = Update.Step<CoachModel, CoachMessage, CoachResources>;

const needsBlocks = (model: CoachModel, planId: PlanId) =>
  model.plans.some(
    (plan) =>
      plan.id === planId &&
      PlanStatusSchema.guards.Ready(plan.status) &&
      plan.blocks.length === 0
  );

const isActive = (model: CoachModel, planId: PlanId) =>
  model.plans.some((plan) => plan.id === planId && plan.role === "active");

const showPlan = (model: CoachModel, planId: PlanId): Return => ({
  commands: [
    ...(needsBlocks(model, planId) ? [ReadPlan({ planId })] : []),
    ...(isActive(model, planId) ? [LoadProgress({ planId })] : []),
  ],
  model: {
    ...model,
    drawerOpen: false,
    pane: Pane.Plan({ planId }),
  },
});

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
    ConfirmedNextBlock:
      ({ checkIn, planId }) =>
      (model) => ({ commands: [RequestNextBlock({ checkIn, planId })], model }),
    SelectedPlan:
      ({ planId }) =>
      (model) =>
        showPlan(model, planId),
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

const withActive = (
  plans: readonly PlanRecord[],
  record: PlanRecord
): readonly PlanRecord[] =>
  upsert(
    plans.map((plan) =>
      plan.role === "active" && plan.id !== record.id
        ? { ...plan, role: "draft" as const }
        : plan
    ),
    record
  );

const pollWhilePending = (record: PlanRecord) =>
  PlanStatusSchema.guards.Pending(record.status) ||
  blockInProgress(record.blocks)
    ? [PollPlan({ planId: record.id })]
    : [];

const followPlan = (record: PlanRecord, announce: boolean): CoachStep =>
  Update.combine([
    (model: CoachModel): Return => ({
      commands: pollWhilePending(record),
      model: { ...model, plans: upsert(model.plans, record) },
    }),
    chatStep((chat) => Chat.planChanged(chat, record, announce)),
  ]);

const nextBlockPrompt = (model: CoachModel, planId: PlanId) =>
  `Let's plan the next block of "${model.plans.find((plan) => plan.id === planId)?.goal.title ?? "my plan"}".`;

const loadedAccount = (model: CoachModel, status: AccountStatus): Return => {
  if (AccountStatusSchema.guards.SignedOut(status)) {
    return { model: { ...model, account: signedOut() } };
  }

  if (Account.guards.SignedIn(model.account)) {
    return { model };
  }

  return {
    commands: [LoadStatus(), LoadPlans()],
    model: { ...model, account: Account.SignedIn({ email: status.email }) },
  };
};

const whenSignedOut = (
  model: CoachModel,
  change: (account: typeof Account.SignedOut.Type) => Return
): Return =>
  Account.guards.SignedOut(model.account) ? change(model.account) : { model };

export const update = (model: CoachModel, message: CoachMessage): Return =>
  Message.match<Return>(message, {
    ActivatedPlan: ({ record }) => ({
      commands: [LoadProgress({ planId: record.id })],
      model: {
        ...model,
        activation: Activation.Idle(),
        plans: withActive(model.plans, record),
      },
    }),
    ClickedChat: () => ({
      model: { ...model, drawerOpen: false, pane: Pane.Chat() },
    }),
    ClickedDisconnect: () => openDisconnectDialog(model),
    ClickedNewChat: () =>
      Turn.guards.Thinking(model.chat.turn)
        ? { model }
        : chatStep(Chat.restart)({
            ...model,
            drawerOpen: false,
            pane: Pane.Chat(),
          }),
    ClickedPlan: ({ planId }) => showPlan(model, planId),
    ClickedPlanNextBlock: ({ planId }) =>
      chatStep((chat) => Chat.ask(chat, nextBlockPrompt(model, planId)))({
        ...model,
        drawerOpen: false,
        pane: Pane.Chat(),
      }),
    ClickedStartPlan: ({ planId }) =>
      Activation.guards.Starting(model.activation)
        ? { model }
        : {
            commands: [ActivatePlan({ planId })],
            model: { ...model, activation: Activation.Starting({ planId }) },
          },
    ClickedUseDifferentEmail: () =>
      Account.guards.LinkSent(model.account)
        ? { model: { ...model, account: signedOut(model.account.email) } }
        : { model },
    ClosedDrawer: () => ({ model: { ...model, drawerOpen: false } }),
    FailedAccount: () => ({
      model: { ...model, connection: Connection.Unreachable() },
    }),
    FailedPlans: () => ({ model }),
    FailedPoll: ({ planId }) => ({
      commands: [PollPlan({ planId })],
      model,
    }),
    FailedProgress: () => ({ model }),
    FailedRead: () => ({ model }),
    FailedStatus: () => ({
      commands: [LoadAccount()],
      model: { ...model, connection: Connection.Unreachable() },
    }),
    GotChatMessage: ({ message: chatMessage }) => foldChat(model, chatMessage),
    GotDisconnectDialogMessage: ({ message: dialogMessage }) =>
      foldDisconnectDialog(model, dialogMessage),
    LoadedAccount: ({ status }) => loadedAccount(model, status),
    LoadedPlans: ({ plans }) => ({
      commands: plans.flatMap(pollWhilePending),
      model: { ...model, plans },
    }),
    LoadedProgress: ({ planId, progress }) => ({
      model: { ...model, progress: Option.some({ planId, progress }) },
    }),
    LoadedStatus: ({ connected }) =>
      connected
        ? chatStep(Chat.open)({
            ...model,
            connection: Connection.Connected(),
          })
        : { model: { ...model, connection: Connection.Disconnected() } },
    PolledPlan: ({ record }) => followPlan(record, false)(model),
    RefusedActivation: ({ message: refusal, planId }) => ({
      model: {
        ...model,
        activation: Activation.Refused({ message: refusal, planId }),
      },
    }),
    RefusedBlock: ({ message: refusal }) =>
      chatStep((chat) => Chat.planRefused(chat, refusal))(model),
    RefusedLink: ({ message: refusal }) =>
      whenSignedOut(model, (account) => ({
        model: {
          ...model,
          account: Account.SignedOut({
            ...account,
            refusal: Option.some(refusal),
            sending: false,
          }),
        },
      })),
    RefusedPlan: ({ message: refusal }) =>
      chatStep((chat) => Chat.planRefused(chat, refusal))(model),
    RequestedBlock: ({ record }) =>
      followPlan(
        record,
        false
      )({
        ...model,
        drawerOpen: false,
        pane: Pane.Plan({ planId: record.id }),
      }),
    RequestedPlan: ({ record }) => followPlan(record, true)(model),
    SentLink: ({ email, expiresInMinutes }) => ({
      model: {
        ...model,
        account: Account.LinkSent({ email, expiresInMinutes }),
        signInNotice: Option.none(),
      },
    }),
    SubmittedEmail: () =>
      whenSignedOut(model, (account) =>
        account.sending
          ? { model }
          : {
              commands: [RequestSignInLink({ email: account.email })],
              model: {
                ...model,
                account: Account.SignedOut({
                  ...account,
                  refusal: Option.none(),
                  sending: true,
                }),
              },
            }
      ),
    ToggledDrawer: () => ({
      model: { ...model, drawerOpen: !model.drawerOpen },
    }),
    TypedEmail: ({ email }) =>
      whenSignedOut(model, (account) => ({
        model: {
          ...model,
          account: Account.SignedOut({
            ...account,
            email,
            refusal: Option.none(),
          }),
        },
      })),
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
  CoachResources
> = (flags) => ({
  commands: [LoadAccount()],
  model: initialModel(flags),
});
