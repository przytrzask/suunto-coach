import { Dialog } from "@foldkit/ui";
import {
  AccountStatusSchema,
  PlanIdSchema,
  PlanRecordSchema,
} from "@rat-stack/core/contracts";
import { Schema } from "effect";
import { defineMessageUnion } from "foldkit/message";

import { Message as ChatMessage } from "./chat/message.js";

export const Message = defineMessageUnion({
  ClickedDisconnect: {},
  ClickedPlan: { planId: PlanIdSchema },
  ClickedUseDifferentEmail: {},
  FailedAccount: {},
  FailedPlans: {},
  FailedPoll: { planId: PlanIdSchema },
  FailedStatus: {},
  GotChatMessage: { message: ChatMessage },
  GotDisconnectDialogMessage: { message: Dialog.Message },
  LoadedAccount: { status: AccountStatusSchema },
  LoadedPlans: { plans: Schema.Array(PlanRecordSchema) },
  LoadedStatus: { connected: Schema.Boolean },
  PolledPlan: { record: PlanRecordSchema },
  RefusedLink: { message: Schema.String },
  RefusedPlan: { message: Schema.String },
  RequestedPlan: { record: PlanRecordSchema },
  SentLink: { email: Schema.String, expiresInMinutes: Schema.Int },
  SubmittedEmail: {},
  TypedEmail: { email: Schema.String },
});

export type CoachMessage = typeof Message.Type;
