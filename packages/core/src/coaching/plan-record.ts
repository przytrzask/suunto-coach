import { Schema } from "effect";

import { PlanViolationSchema } from "./plan-rules.js";
import {
  AthleteIdSchema,
  MAX_DETAILED_WEEKS,
  MAX_GOAL_WEEKS,
  PlanIdSchema,
  PlanOutlineSchema,
  PlanWeekSchema,
  TrainingGoalSchema,
} from "./training.js";
import type { IdentifiedDraft } from "./training.js";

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
  Ready: PlanOutlineSchema.fields,
});

export type PlanStatus = typeof PlanStatusSchema.Type;

export const BlockStatusSchema = Schema.TaggedUnion({
  Failed: { reason: PlanFailureReasonSchema },
  Pending: {},
  Ready: {},
});

export type BlockStatus = typeof BlockStatusSchema.Type;

export const CHECK_IN_MAX = 1000;

export const CheckInSchema = Schema.Struct({
  summary: Schema.NonEmptyString.check(
    Schema.isMaxLength(CHECK_IN_MAX)
  ).annotate({
    description:
      "What the athlete said about the last block: how it felt, missed sessions, changes to fitness, health, or schedule",
  }),
});

export type CheckIn = typeof CheckInSchema.Type;

export const PlanBlockSchema = Schema.Struct({
  block: Schema.Int.check(
    Schema.isBetween({ maximum: MAX_GOAL_WEEKS, minimum: 1 })
  ),
  checkIn: Schema.optionalKey(CheckInSchema),
  phase: Schema.String.check(Schema.isMaxLength(40)),
  status: BlockStatusSchema,
  weeks: Schema.Array(PlanWeekSchema).check(
    Schema.isMaxLength(MAX_DETAILED_WEEKS)
  ),
});

export type PlanBlock = typeof PlanBlockSchema.Type;

export const PlanRoleSchema = Schema.Literals(["draft", "active"]).annotate({
  description:
    "Which plan the athlete follows: at most one active plan; every other plan is a draft",
});

export type PlanRole = typeof PlanRoleSchema.Type;

export const PlanRecordSchema = Schema.Struct({
  athlete: AthleteIdSchema,
  blocks: Schema.Array(PlanBlockSchema),
  createdAt: Schema.String,
  goal: TrainingGoalSchema,
  id: PlanIdSchema,
  role: PlanRoleSchema,
  status: PlanStatusSchema,
});

export type PlanRecord = typeof PlanRecordSchema.Type;

export const firstBlock = (draft: IdentifiedDraft): PlanBlock => ({
  block: 1,
  phase:
    draft.phases.find((phase) => phase.fromWeek <= 1 && phase.toWeek >= 1)
      ?.name ?? "",
  status: BlockStatusSchema.cases.Ready.make({}),
  weeks: draft.weeks,
});
