import { Effect, FiberSet, Layer, Schema } from "effect";

import { CoachingConfig } from "./coaching-config.js";
import { runPlanMachine } from "./plan-machine.js";
import { PlanPolicySchema } from "./plan-rules.js";
import type { Coach, PlanStore, TrainingHistory } from "./ports.js";
import { PlanRuns } from "./ports.js";

export const localPlanRunsLayer = Layer.effect(
  PlanRuns,
  Effect.gen(function* makeLocalPlanRuns() {
    const config = yield* CoachingConfig;

    const policy = yield* Schema.decodeEffect(PlanPolicySchema)({
      baselineFloorMinutes: config.baselineFloorMinutes,
      baselineWeeks: config.baselineWeeks,
      rampRatio: config.rampRatio,
    }).pipe(Effect.orDie);

    const services = yield* Effect.context<
      Coach | PlanStore | TrainingHistory
    >();

    const runs = yield* FiberSet.make();

    return PlanRuns.of({
      start: (record) =>
        FiberSet.run(
          runs,
          runPlanMachine({
            maxAttempts: Math.max(1, config.maxAttempts),
            policy,
            record,
          }).pipe(Effect.provide(services))
        ).pipe(Effect.asVoid),
    });
  })
);
