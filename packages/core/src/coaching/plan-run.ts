import { DateTime, Effect, Option, Schema } from "effect";

import { runBlockMachine } from "./block-machine.js";
import { CoachingConfig } from "./coaching-config.js";
import { nextBlock } from "./next-block.js";
import { runPlanMachine } from "./plan-machine.js";
import type { PlanRecord } from "./plan-record.js";
import { BlockStatusSchema, PlanStatusSchema } from "./plan-record.js";
import { PlanPolicySchema } from "./plan-rules.js";

export const planRunSettings = Effect.gen(function* decodePlanRunSettings() {
  const config = yield* CoachingConfig;

  const policy = yield* Schema.decodeEffect(PlanPolicySchema)({
    baselineFloorMinutes: config.baselineFloorMinutes,
    baselineWeeks: config.baselineWeeks,
    rampRatio: config.rampRatio,
    targets: {
      heartRate: { max: config.heartRateMax, min: config.heartRateMin },
      power: { max: config.powerMax, min: config.powerMin },
      speed: { max: config.speedMax, min: config.speedMin },
    },
  }).pipe(Effect.orDie);

  return { maxAttempts: Math.max(1, config.maxAttempts), policy };
});

export const runPlan = Effect.fn("runPlan")(function* runPlan(
  record: PlanRecord
) {
  const settings = yield* planRunSettings;

  return yield* runPlanMachine({ ...settings, record });
});

export const pendingBlock = (record: PlanRecord, block: number) => {
  const stored = record.blocks.find((candidate) => candidate.block === block);

  if (
    stored === undefined ||
    !BlockStatusSchema.guards.Pending(stored.status) ||
    stored.checkIn === undefined ||
    !PlanStatusSchema.guards.Ready(record.status)
  ) {
    return Option.none();
  }

  const range = nextBlock({ ...record, phases: record.status.phases });

  return range?.block === block
    ? Option.some({ checkIn: stored.checkIn, range })
    : Option.none();
};

export const runBlock = Effect.fn("runBlock")(function* runBlock(
  record: PlanRecord,
  block: number
) {
  const pending = pendingBlock(record, block);

  if (Option.isNone(pending)) {
    return Option.none();
  }

  const settings = yield* planRunSettings;
  const today = DateTime.formatIsoDateUtc(yield* DateTime.now);

  const outcome = yield* runBlockMachine({
    ...settings,
    block: pending.value.range,
    checkIn: pending.value.checkIn,
    record,
    today,
  });

  return Option.some(outcome);
});
