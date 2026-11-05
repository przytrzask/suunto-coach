import {
  GoalEventSchema,
  PlanIdSchema,
  PlanRecordSchema,
} from "@rat-stack/core/contracts";
import { Schema } from "effect";
import { defineMessageUnion } from "foldkit/message";

export const Message = defineMessageUnion({
  ChangedDaysPerWeek: { value: Schema.String },
  ChangedEvent: { value: GoalEventSchema },
  ChangedNotes: { value: Schema.String },
  ChangedStartsOn: { value: Schema.String },
  ChangedWeeks: { value: Schema.String },
  ClickedPlan: { planId: PlanIdSchema },
  FailedPlans: {},
  FailedPoll: { planId: PlanIdSchema },
  FailedStatus: {},
  LoadedPlans: { plans: Schema.Array(PlanRecordSchema) },
  LoadedStatus: { connected: Schema.Boolean },
  PolledPlan: { record: PlanRecordSchema },
  RefusedPlan: { message: Schema.String },
  RequestedPlan: { record: PlanRecordSchema },
  SubmittedGoal: {},
});

export type CoachMessage = typeof Message.Type;
