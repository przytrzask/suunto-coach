import { DatePicker, Dialog, Listbox, RadioGroup } from "@foldkit/ui";
import { PlanIdSchema, PlanRecordSchema } from "@rat-stack/core/contracts";
import { Schema } from "effect";
import { defineMessageUnion } from "foldkit/message";

export const Message = defineMessageUnion({
  ChangedNotes: { value: Schema.String },
  ChangedWeeks: { value: Schema.String },
  ClickedDisconnect: {},
  ClickedPlan: { planId: PlanIdSchema },
  FailedPlans: {},
  FailedPoll: { planId: PlanIdSchema },
  FailedStatus: {},
  GotDaysPickerMessage: { message: RadioGroup.Message },
  GotDisconnectDialogMessage: { message: Dialog.Message },
  GotGoalPickerMessage: { message: Listbox.Message },
  GotStartsOnPickerMessage: { message: DatePicker.Message },
  LoadedPlans: { plans: Schema.Array(PlanRecordSchema) },
  LoadedStatus: { connected: Schema.Boolean },
  PolledPlan: { record: PlanRecordSchema },
  RefusedPlan: { message: Schema.String },
  RequestedPlan: { record: PlanRecordSchema },
  SubmittedGoal: {},
});

export type CoachMessage = typeof Message.Type;
