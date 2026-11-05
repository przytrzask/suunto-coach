import { Schema } from "effect";

import { PlanViolationSchema } from "./plan-rules.js";
import {
  AthleteIdSchema,
  PlanDraftSchema,
  PlanIdSchema,
  TrainingGoalSchema,
} from "./training.js";

export const PlanFailureReasonSchema = Schema.TaggedUnion({
  CoachUnavailable: {},
  PlanRejected: { violations: Schema.Array(PlanViolationSchema) },
  SuuntoNotConnected: {},
  TrainingHistoryUnavailable: {},
});

export type PlanFailureReason = typeof PlanFailureReasonSchema.Type;

export const PlanStatusSchema = Schema.TaggedUnion({
  Failed: { reason: PlanFailureReasonSchema },
  Pending: {},
  Ready: { draft: PlanDraftSchema },
});

export type PlanStatus = typeof PlanStatusSchema.Type;

export const PlanRecordSchema = Schema.Struct({
  athlete: AthleteIdSchema,
  createdAt: Schema.String,
  goal: TrainingGoalSchema,
  id: PlanIdSchema,
  status: PlanStatusSchema,
});

export type PlanRecord = typeof PlanRecordSchema.Type;
