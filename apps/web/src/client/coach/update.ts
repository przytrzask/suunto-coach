import { Dialog } from "@foldkit/ui";
import type { PlanRecord } from "@rat-stack/core/contracts";
import { PlanStatusSchema } from "@rat-stack/core/contracts";
import { Option } from "effect";
import { Update } from "foldkit";
import type { ApplicationInit } from "foldkit/runtime";

import type { CoachClient } from "./coach-client.js";
import {
  LoadPlans,
  LoadStatus,
  PollPlan,
  RequestPlan,
  decodeGoal,
} from "./command.js";
import { Message } from "./message.js";
import type { CoachMessage } from "./message.js";
import type { CoachModel, CoachPageFlags, GoalFormValues } from "./model.js";
import { Connection, Submission, initialModel } from "./model.js";

type Return = Update.Return<CoachModel, CoachMessage, CoachClient>;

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

const withForm = (
  model: CoachModel,
  form: Partial<GoalFormValues>
): Return => ({
  model: { ...model, form: { ...model.form, ...form } },
});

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

export const goalFromForm = (form: GoalFormValues) =>
  decodeGoal({
    daysPerWeek: Number(form.daysPerWeek),
    event: form.event,
    notes: form.notes,
    startsOn: form.startsOn,
    weeks: Number(form.weeks),
  });

export const update = (model: CoachModel, message: CoachMessage): Return =>
  Message.match<Return>(message, {
    ChangedDaysPerWeek: ({ value }) => withForm(model, { daysPerWeek: value }),
    ChangedEvent: ({ value }) => withForm(model, { event: value }),
    ChangedNotes: ({ value }) => withForm(model, { notes: value }),
    ChangedStartsOn: ({ value }) => withForm(model, { startsOn: value }),
    ChangedWeeks: ({ value }) => withForm(model, { weeks: value }),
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
    LoadedStatus: ({ connected }) => ({
      model: {
        ...model,
        connection: connected
          ? Connection.Connected()
          : Connection.Disconnected(),
      },
    }),
    PolledPlan: ({ record }) => ({
      commands: pollWhilePending(record),
      model: { ...model, plans: upsert(model.plans, record) },
    }),
    RefusedPlan: ({ message: refusal }) => ({
      model: { ...model, submission: Submission.Refused({ message: refusal }) },
    }),
    RequestedPlan: ({ record }) => ({
      commands: pollWhilePending(record),
      model: {
        ...model,
        plans: upsert(model.plans, record),
        selected: Option.some(record.id),
        submission: Submission.Idle(),
      },
    }),
    SubmittedGoal: () =>
      Option.match(goalFromForm(model.form), {
        onNone: () => ({
          model: {
            ...model,
            submission: Submission.Refused({
              message:
                "Check the goal: 1 to 24 weeks, 2 to 7 days a week, and a real start date.",
            }),
          },
        }),
        onSome: (goal) => ({
          commands: [RequestPlan({ goal })],
          model: { ...model, submission: Submission.Submitting() },
        }),
      }),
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
