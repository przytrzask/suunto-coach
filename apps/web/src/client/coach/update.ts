import { DatePicker, Dialog, Listbox, RadioGroup } from "@foldkit/ui";
import type { PlanRecord } from "@rat-stack/core/contracts";
import { MAX_GOAL_WEEKS, PlanStatusSchema } from "@rat-stack/core/contracts";
import { Option, Schema } from "effect";
import { Update } from "foldkit";
import { CalendarDateFromIsoString } from "foldkit/calendar";
import type { ApplicationInit } from "foldkit/runtime";

import type { CoachClient } from "./coach-client.js";
import {
  LoadPlans,
  LoadStatus,
  PollPlan,
  RequestPlan,
  decodeGoal,
} from "./command.js";
import { DaysPicker, GoalPicker } from "./controls.js";
import { Message } from "./message.js";
import type { CoachMessage } from "./message.js";
import type { CoachModel, CoachPageFlags, GoalFormValues } from "./model.js";
import {
  Connection,
  GoalFormEventSchema,
  Submission,
  goalFormEvents,
  initialModel,
} from "./model.js";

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

const isGoalEvent = Schema.is(GoalFormEventSchema);

const encodeCalendarDate = Schema.encodeSync(CalendarDateFromIsoString);

const withFormStep =
  (form: Partial<GoalFormValues>): Update.Step<CoachModel, CoachMessage> =>
  (model) => ({ model: { ...model, form: { ...model.form, ...form } } });

const foldGoalPicker = Update.foldChild({
  foldOutMessage: Listbox.OutMessage.match<
    Update.Step<CoachModel, CoachMessage>
  >({
    Selected: ({ value }) =>
      isGoalEvent(value)
        ? withFormStep({ event: value })
        : (model) => ({ model }),
  }),
  read: (model: CoachModel) => Option.some(model.goalPicker),
  toParentMessage: (message: Listbox.Message) =>
    Message.GotGoalPickerMessage({ message }),
  update: GoalPicker.update,
  write: (model: CoachModel, goalPicker: Listbox.Model) => ({
    ...model,
    goalPicker,
  }),
});

const foldDaysPicker = Update.foldChild({
  foldOutMessage: RadioGroup.OutMessage.match<
    Update.Step<CoachModel, CoachMessage>
  >({
    Selected: ({ value }) => withFormStep({ daysPerWeek: value }),
  }),
  read: (model: CoachModel) => Option.some(model.daysPicker),
  toParentMessage: (message: RadioGroup.Message) =>
    Message.GotDaysPickerMessage({ message }),
  update: DaysPicker.update,
  write: (model: CoachModel, daysPicker: RadioGroup.Model) => ({
    ...model,
    daysPicker,
  }),
});

const foldStartsOnPicker = Update.foldChild({
  foldOutMessage: DatePicker.OutMessage.match<
    Update.Step<CoachModel, CoachMessage>
  >({
    ChangedViewMonth: () => (model) => ({ model }),
    ClearedDate: () => (model) => ({ model }),
    SelectedDate: ({ date }) =>
      withFormStep({ startsOn: encodeCalendarDate(date) }),
  }),
  read: (model: CoachModel) => Option.some(model.startsOnPicker),
  toParentMessage: (message: DatePicker.Message) =>
    Message.GotStartsOnPickerMessage({ message }),
  update: DatePicker.update,
  write: (model: CoachModel, startsOnPicker: DatePicker.Model) => ({
    ...model,
    startsOnPicker,
  }),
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
    notes: form.notes,
    sports: [goalFormEvents[form.event].sport],
    startsOn: form.startsOn,
    title: goalFormEvents[form.event].title,
    weeks: Number(form.weeks),
  });

export const update = (model: CoachModel, message: CoachMessage): Return =>
  Message.match<Return>(message, {
    ChangedNotes: ({ value }) => withForm(model, { notes: value }),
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
    GotDaysPickerMessage: ({ message: pickerMessage }) =>
      foldDaysPicker(model, pickerMessage),
    GotDisconnectDialogMessage: ({ message: dialogMessage }) =>
      foldDisconnectDialog(model, dialogMessage),
    GotGoalPickerMessage: ({ message: pickerMessage }) =>
      foldGoalPicker(model, pickerMessage),
    GotStartsOnPickerMessage: ({ message: pickerMessage }) =>
      foldStartsOnPicker(model, pickerMessage),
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
              message: `Check the goal: 1 to ${MAX_GOAL_WEEKS} weeks, 2 to 7 days a week, and a real start date.`,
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
