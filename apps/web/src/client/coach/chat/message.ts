import { DatePicker } from "@foldkit/ui";
import {
  CheckInSchema,
  CoachReplySchema,
  PlanIdSchema,
  TrainingGoalSchema,
} from "@rat-stack/core/contracts";
import { Schema } from "effect";
import { defineMessageUnion } from "foldkit/message";

export const TurnFailureSchema = Schema.Literals([
  "limit",
  "notConnected",
  "timeout",
  "unavailable",
]);

export const Message = defineMessageUnion({
  ChangedDraft: { value: Schema.String },
  ClickedChange: {},
  ClickedCreatePlan: { goal: TrainingGoalSchema },
  ClickedNewChat: {},
  ClickedPlanBlock: { checkIn: CheckInSchema, planId: PlanIdSchema },
  ClickedRetry: {},
  ClickedRetryPlan: { goal: TrainingGoalSchema },
  ClickedViewPlan: { planId: PlanIdSchema },
  FailedTurn: { reason: TurnFailureSchema },
  FocusedComposer: {},
  GotDatePickerMessage: { message: DatePicker.Message },
  PickedChoice: { option: Schema.String },
  PickedNumber: {},
  ReceivedReply: { reply: CoachReplySchema },
  SteppedNumber: { delta: Schema.Int },
  SubmittedDraft: {},
});

export type ChatMessage = typeof Message.Type;

export const OutMessage = defineMessageUnion({
  ConfirmedGoal: { goal: TrainingGoalSchema },
  ConfirmedNextBlock: { checkIn: CheckInSchema, planId: PlanIdSchema },
  SelectedPlan: { planId: PlanIdSchema },
});

export type ChatOutMessage = typeof OutMessage.Type;
