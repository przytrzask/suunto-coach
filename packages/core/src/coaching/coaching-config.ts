import { Config } from "effect";

import { ConfigService } from "../config-service.js";

export class CoachingConfig extends ConfigService.Service<CoachingConfig>()(
  "@rat-stack/core/CoachingConfig",
  {
    baselineFloorMinutes: Config.Int("PLAN_BASELINE_FLOOR_MINUTES").pipe(
      Config.withDefault(90)
    ),
    baselineWeeks: Config.Int("PLAN_BASELINE_WEEKS").pipe(
      Config.withDefault(4)
    ),
    maxAttempts: Config.Int("PLAN_MAX_ATTEMPTS").pipe(Config.withDefault(3)),
    rampRatio: Config.Number("PLAN_RAMP_RATIO").pipe(Config.withDefault(0.1)),
  }
) {}
