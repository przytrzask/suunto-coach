import { Dialog } from "@foldkit/ui";
import {
  AccountStatusSchema,
  PlanIdSchema,
  PlanProgressSchema,
  PlanRecordSchema,
} from "@rat-stack/core/contracts";
import { Schema } from "effect";
import { defineMessageUnion } from "foldkit/message";

import { Message as ChatMessage } from "./chat/message.js";

export const Message = defineMessageUnion({
  ActivatedPlan: { record: PlanRecordSchema },
  ClickedChat: {},
  ClickedDisconnect: {},
  ClickedNewChat: {},
  ClickedPlan: { planId: PlanIdSchema },
  ClickedPlanNextBlock: { planId: PlanIdSchema },
  ClickedStartPlan: { planId: PlanIdSchema },
  ClickedUseDifferentEmail: {},
  ClosedDrawer: {},
  FailedAccount: {},
  FailedPlans: {},
  FailedPoll: { planId: PlanIdSchema },
  FailedProgress: { planId: PlanIdSchema },
  FailedRead: { planId: PlanIdSchema },
  FailedStatus: {},
  GotChatMessage: { message: ChatMessage },
  GotDisconnectDialogMessage: { message: Dialog.Message },
  LoadedAccount: { status: AccountStatusSchema },
  LoadedPlans: { plans: Schema.Array(PlanRecordSchema) },
  LoadedProgress: { planId: PlanIdSchema, progress: PlanProgressSchema },
  LoadedStatus: { connected: Schema.Boolean },
  PolledPlan: { record: PlanRecordSchema },
  RefusedActivation: { message: Schema.String, planId: PlanIdSchema },
  RefusedBlock: { message: Schema.String },
  RefusedLink: { message: Schema.String },
  RefusedPlan: { message: Schema.String },
  RequestedBlock: { record: PlanRecordSchema },
  RequestedPlan: { record: PlanRecordSchema },
  SentLink: { email: Schema.String, expiresInMinutes: Schema.Int },
  SubmittedEmail: {},
  ToggledDrawer: {},
  TypedEmail: { email: Schema.String },
});

export type CoachMessage = typeof Message.Type;
