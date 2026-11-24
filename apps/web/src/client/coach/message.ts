import { Dialog } from "@foldkit/ui";
import { PlanIdSchema, PlanRecordSchema } from "@rat-stack/core/contracts";
import { Schema } from "effect";
import { defineMessageUnion } from "foldkit/message";

import { Message as ChatMessage } from "./chat/message.js";

export const Message = defineMessageUnion({
  ClickedDisconnect: {},
  ClickedPlan: { planId: PlanIdSchema },
  FailedPlans: {},
  FailedPoll: { planId: PlanIdSchema },
  FailedStatus: {},
  GotChatMessage: { message: ChatMessage },
  GotDisconnectDialogMessage: { message: Dialog.Message },
  LoadedPlans: { plans: Schema.Array(PlanRecordSchema) },
  LoadedStatus: { connected: Schema.Boolean },
  PolledPlan: { record: PlanRecordSchema },
  RefusedPlan: { message: Schema.String },
  RequestedPlan: { record: PlanRecordSchema },
});

export type CoachMessage = typeof Message.Type;
