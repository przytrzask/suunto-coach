import { defineContract } from "@rat-stack/capability/contract";
import { Schema } from "effect";

import {
  PlanStoreUnavailable,
  SuuntoConnectionFailed,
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
  SuuntoConnectionFailed,
  SuuntoNotConnected,
  TrainingHistoryUnavailable,
  UnknownPlan,
} from "./coaching/errors.js";

export {
  SuuntoConnectionFailureSchema,
  type SuuntoConnectionFailure,
} from "./coaching/suunto-connection-failed.js";

export {
  PlanFailureReasonSchema,
  PlanRecordSchema,
  PlanStatusSchema,
} from "./coaching/plan-record.js";

export {
  PlanViolationSchema,
  detailedWeekCount,
} from "./coaching/plan-rules.js";

export {
  AthleteIdSchema,
  IsoDateSchema,
  MAX_DETAILED_WEEKS,
  MAX_GOAL_WEEKS,
  PlanDraftSchema,
  PlanIdSchema,
  PlanPhaseSchema,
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
  type PlanPhase,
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

const isWebUrl = (input: string) =>
  URL.canParse(input) && ["http:", "https:"].includes(new URL(input).protocol);

export const connectSuuntoContract = defineContract("connectSuunto", {
  annotations: { openWorld: true },
  description:
    "Start connecting the athlete's Suunto account and return the Suunto sign-in URL",
  failure: SuuntoConnectionFailed,
  input: Schema.Struct({
    callbackUrl: Schema.String.check(
      Schema.makeFilter(isWebUrl, { description: "an http or https URL" })
    ).annotate({
      description: "Where Suunto sends the athlete back after sign-in",
    }),
  }),
  output: Schema.Struct({ authorizeUrl: Schema.String }),
});

export const completeSuuntoConnectionContract = defineContract(
  "completeSuuntoConnection",
  {
    annotations: { openWorld: true },
    description:
      "Finish connecting Suunto with the code and state Suunto returned to the callback",
    failure: SuuntoConnectionFailed,
    input: Schema.Struct({
      code: Schema.NonEmptyString.check(Schema.isMaxLength(4096)),
      state: Schema.NonEmptyString.check(Schema.isMaxLength(256)),
    }),
    output: Schema.Struct({ connected: Schema.Literal(true) }),
  }
);

export const disconnectSuuntoContract = defineContract("disconnectSuunto", {
  annotations: { destructive: true, idempotent: true, openWorld: true },
  description: "Revoke and forget the athlete's Suunto connection",
  failure: SuuntoConnectionFailed,
  input: Schema.Struct({}),
  output: Schema.Struct({ connected: Schema.Literal(false) }),
});

export const coachingContracts = [
  requestPlanContract,
  readPlanContract,
  listPlansContract,
  suuntoStatusContract,
] as const;

export type { PlanFailureReason, PlanRecord } from "./coaching/plan-record.js";

export type { PlanViolation } from "./coaching/plan-rules.js";
