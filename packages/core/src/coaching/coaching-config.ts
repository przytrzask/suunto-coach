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
    heartRateMax: Config.Number("PLAN_HR_MAX").pipe(Config.withDefault(1)),
    heartRateMin: Config.Number("PLAN_HR_MIN").pipe(Config.withDefault(0.5)),
    maxAttempts: Config.Int("PLAN_MAX_ATTEMPTS").pipe(Config.withDefault(3)),
    powerMax: Config.Number("PLAN_POWER_MAX").pipe(Config.withDefault(1.5)),
    powerMin: Config.Number("PLAN_POWER_MIN").pipe(Config.withDefault(0.4)),
    rampRatio: Config.Number("PLAN_RAMP_RATIO").pipe(Config.withDefault(0.1)),
    speedMax: Config.Number("PLAN_SPEED_MAX").pipe(Config.withDefault(1.3)),
    speedMin: Config.Number("PLAN_SPEED_MIN").pipe(Config.withDefault(0.5)),
  }
) {}
