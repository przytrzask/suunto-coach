import type {
  EffortLabel,
  Sport,
  Step,
  StepEntry,
  StepIntent,
} from "@rat-stack/core/contracts";
import {
  StepLengthSchema,
  StepTargetSchema,
  expandedSteps,
} from "@rat-stack/core/contracts";

export type Zone = 1 | 2 | 3 | 4 | 5 | 6;

export interface Bar {
  readonly weight: number;
  readonly zone: Zone;
}

type ZoneLimits = readonly [number, number, number, number, number];

const ZONES: readonly Zone[] = [1, 2, 3, 4, 5, 6];

const POWER_ZONES: ZoneLimits = [0.56, 0.76, 0.91, 1.06, 1.21];

const HEART_RATE_ZONES: ZoneLimits = [0.6, 0.7, 0.8, 0.9, 0.97];

const SPEED_ZONES: ZoneLimits = [0.78, 0.88, 0.96, 1.03, 1.1];

const EFFORT_ZONE: Record<EffortLabel, Zone> = {
  easy: 2,
  hard: 5,
  max: 6,
  steady: 3,
};

const OPEN_ZONE: Record<StepIntent, Zone> = {
  cooldown: 2,
  recover: 1,
  rest: 1,
  warmup: 2,
  work: 3,
};

const SECONDS_PER_METER: Record<Sport, number> = {
  other: 0.4,
  ride: 0.12,
  run: 0.33,
  strength: 0.4,
  swim: 1.2,
  "trail-run": 0.4,
};

const UNTIL_LAP_SECONDS = 60;

const zoneOf = (
  range: { readonly high: number; readonly low: number },
  limits: ZoneLimits
): Zone => {
  const middle = (range.high + range.low) / 2;
  const below = limits.filter((limit) => middle >= limit).length;

  return ZONES[below] ?? 6;
};

export const stepZone = (step: Step): Zone =>
  StepTargetSchema.match(step.target, {
    Effort: ({ label }) => EFFORT_ZONE[label],
    HeartRate: (range) => zoneOf(range, HEART_RATE_ZONES),
    Open: () => OPEN_ZONE[step.intent],
    Power: (range) => zoneOf(range, POWER_ZONES),
    Speed: (range) => zoneOf(range, SPEED_ZONES),
  });

const barSeconds = (sport: Sport, step: Step) =>
  StepLengthSchema.match(step.length, {
    Distance: ({ meters }) => meters * SECONDS_PER_METER[sport],
    Time: ({ seconds }) => seconds,
    UntilLap: () => UNTIL_LAP_SECONDS,
  });

export const profileBars = (
  sport: Sport,
  steps: readonly StepEntry[]
): readonly Bar[] =>
  expandedSteps(steps).map((step) => ({
    weight: Math.max(1, barSeconds(sport, step)),
    zone: stepZone(step),
  }));

export const zoneHeight = (zone: Zone) => `${20 + zone * 13}%`;
