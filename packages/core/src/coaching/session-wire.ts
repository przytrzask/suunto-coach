import { Schema } from "effect";

import {
  DraftSessionSchema,
  MAX_DETAILED_WEEKS,
  PlanOutlineSchema,
  StepIntentSchema,
} from "./training.js";

export const WireStepSchema = Schema.Struct({
  amount: Schema.Int,
  high: Schema.Finite,
  intent: StepIntentSchema,
  length: Schema.Literals(["seconds", "meters", "untilLap"]),
  low: Schema.Finite,
  name: Schema.String,
  target: Schema.Literals([
    "power",
    "heartRate",
    "speed",
    "easy",
    "steady",
    "hard",
    "max",
    "open",
  ]),
});

export type WireStep = typeof WireStepSchema.Type;

export const WireBlockSchema = Schema.Struct({
  steps: Schema.Array(WireStepSchema),
  times: Schema.Int,
});

export type WireBlock = typeof WireBlockSchema.Type;

const { steps: _steps, ...sessionFields } = DraftSessionSchema.fields;

export const WireSessionSchema = Schema.Struct({
  ...sessionFields,
  steps: Schema.Array(WireBlockSchema),
});

export type WireSession = typeof WireSessionSchema.Type;

export const WireWeekSchema = Schema.Struct({
  focus: Schema.String.check(Schema.isMaxLength(200)),
  sessions: Schema.Array(WireSessionSchema).check(Schema.isMaxLength(14)),
  week: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
});

export const WirePlanDraftSchema = Schema.Struct({
  ...PlanOutlineSchema.fields,
  weeks: Schema.Array(WireWeekSchema).check(
    Schema.isMaxLength(MAX_DETAILED_WEEKS)
  ),
});

export type WirePlanDraft = typeof WirePlanDraftSchema.Type;

export const WireBlockDraftSchema = Schema.Struct({
  weeks: Schema.Array(WireWeekSchema).check(
    Schema.isMaxLength(MAX_DETAILED_WEEKS)
  ),
});

export type WireBlockDraft = typeof WireBlockDraftSchema.Type;
