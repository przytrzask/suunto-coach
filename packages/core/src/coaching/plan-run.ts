import { Effect, Schema } from "effect";

import { CoachingConfig } from "./coaching-config.js";
import { runPlanMachine } from "./plan-machine.js";
import type { PlanRecord } from "./plan-record.js";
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
