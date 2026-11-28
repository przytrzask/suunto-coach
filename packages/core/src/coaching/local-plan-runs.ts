import { Effect, FiberSet, Layer } from "effect";
import type { SecureRandom } from "effect/crypto/SecureRandom";

import type { CoachingConfig } from "./coaching-config.js";
import { planRunSettings, runPlan } from "./plan-run.js";
import type { Coach, PlanStore, TrainingHistory } from "./ports.js";
import { PlanRuns } from "./ports.js";

export const localPlanRunsLayer = Layer.effect(
  PlanRuns,
  Effect.gen(function* makeLocalPlanRuns() {
    yield* planRunSettings;

    const services = yield* Effect.context<
      Coach | CoachingConfig | PlanStore | SecureRandom | TrainingHistory
    >();

    const runs = yield* FiberSet.make();

    return PlanRuns.of({
      start: (record) =>
        FiberSet.run(runs, runPlan(record).pipe(Effect.provide(services))).pipe(
          Effect.asVoid
        ),
    });
  })
);
