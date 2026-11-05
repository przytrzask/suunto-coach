import { defineContract } from "@rat-stack/capability/contract";
import { Schema } from "effect";

import {
  PlanStoreUnavailable,
  SuuntoNotConnected,
  UnknownPlan,
} from "./coaching/errors.js";
import { PlanRecordSchema } from "./coaching/plan-record.js";
import { PlanIdSchema, TrainingGoalSchema } from "./coaching/training.js";
import { FileStatsError, FileStatsSchema } from "./stats.js";

export { FileStatsError, FileStatsSchema } from "./stats.js";

export const inspectFileContract = defineContract("inspectFile", {
  annotations: { idempotent: true, readOnly: true },
  description: "Count bytes, characters, words, and lines in a file",
  failure: FileStatsError,
  input: Schema.Struct({
    path: Schema.String.annotate({ description: "File to inspect" }),
  }),
  output: FileStatsSchema,
});

export {
  CoachUnavailable,
  PlanRejected,
  PlanStoreUnavailable,
  SuuntoNotConnected,
  TrainingHistoryUnavailable,
  UnknownPlan,
} from "./coaching/errors.js";

export {
  PlanFailureReasonSchema,
  PlanRecordSchema,
  PlanStatusSchema,
} from "./coaching/plan-record.js";

export { PlanViolationSchema } from "./coaching/plan-rules.js";

export {
  AthleteIdSchema,
  GoalEventSchema,
  IsoDateSchema,
  PlanDraftSchema,
  PlanIdSchema,
  PlanWeekSchema,
  PlannedSessionSchema,
  SessionKindSchema,
  SportSchema,
  TrainingGoalSchema,
  TrainingHistorySchema,
  WorkoutSchema,
  type AthleteId,
  type PlanDraft,
  type PlanId,
  type PlanWeek,
  type PlannedSession,
  type Sport,
  type TrainingGoal,
  type TrainingHistoryData,
  type Workout,
} from "./coaching/training.js";

export const PLAN_LIST_LIMIT = 20;

export const requestPlanContract = defineContract("requestPlan", {
  annotations: { openWorld: true },
  description:
    "Start drafting a training plan from the athlete's recent Suunto history and a goal",
  failure: Schema.Union([SuuntoNotConnected, PlanStoreUnavailable]),
  input: TrainingGoalSchema,
  output: PlanRecordSchema,
});

export const readPlanContract = defineContract("readPlan", {
  annotations: { idempotent: true, readOnly: true },
  description: "Read one training plan and its drafting status",
  failure: Schema.Union([UnknownPlan, PlanStoreUnavailable]),
  input: Schema.Struct({ planId: PlanIdSchema }),
  output: PlanRecordSchema,
});

export const listPlansContract = defineContract("listPlans", {
  annotations: { idempotent: true, readOnly: true },
  description: `List the athlete's ${PLAN_LIST_LIMIT} most recent training plans`,
  failure: PlanStoreUnavailable,
  input: Schema.Struct({}),
  output: Schema.Array(PlanRecordSchema),
});

export const suuntoStatusContract = defineContract("suuntoStatus", {
  annotations: { idempotent: true, readOnly: true },
  description: "Report whether a Suunto account is connected",
  failure: Schema.Never,
  input: Schema.Struct({}),
  output: Schema.Struct({ connected: Schema.Boolean }),
});

export const coachingContracts = [
  requestPlanContract,
  readPlanContract,
  listPlansContract,
  suuntoStatusContract,
] as const;

export type { PlanFailureReason, PlanRecord } from "./coaching/plan-record.js";

export type { PlanViolation } from "./coaching/plan-rules.js";
