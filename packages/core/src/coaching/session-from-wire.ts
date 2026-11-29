import { Match } from "effect";

import type {
  WireBlock,
  WireBlockDraft,
  WirePlanDraft,
  WireSession,
  WireStep,
} from "./session-wire.js";
import type {
  DraftSession,
  DraftWeek,
  PlanDraft,
  Step,
  StepEntry,
  StepLength,
  StepTarget,
} from "./training.js";
import {
  RepeatSchema,
  StepLengthSchema,
  StepSchema,
  StepTargetSchema,
  isRepeat,
} from "./training.js";

const { Distance, Time, UntilLap } = StepLengthSchema.cases;

const { Effort, HeartRate, Open, Power, Speed } = StepTargetSchema.cases;

const lengthFromWire = (step: WireStep): StepLength =>
  Match.value(step.length).pipe(
    Match.when("seconds", () => Time.make({ seconds: step.amount })),
    Match.when("meters", () => Distance.make({ meters: step.amount })),
    Match.when("untilLap", () => UntilLap.make({})),
    Match.exhaustive
  );

const targetFromWire = (step: WireStep): StepTarget => {
  const range = { high: step.high, low: step.low };

  return Match.value(step.target).pipe(
    Match.when("power", () => Power.make(range)),
    Match.when("heartRate", () => HeartRate.make(range)),
    Match.when("speed", () => Speed.make(range)),
    Match.when("open", () => Open.make({})),
    Match.orElse((label) => Effort.make({ label }))
  );
};

const stepFromWire = (step: WireStep): Step =>
  StepSchema.make({
    intent: step.intent,
    length: lengthFromWire(step),
    name: step.name,
    target: targetFromWire(step),
  });

const entriesFromWire = (block: WireBlock): readonly StepEntry[] =>
  block.times === 1
    ? block.steps.map(stepFromWire)
    : [
        RepeatSchema.make({
          steps: block.steps.map(stepFromWire),
          times: block.times,
        }),
      ];

export const sessionFromWire = (wire: WireSession): DraftSession => ({
  ...wire,
  steps: wire.steps.flatMap(entriesFromWire),
});

export const draftFromWire = (wire: WirePlanDraft): PlanDraft => ({
  ...wire,
  weeks: wire.weeks.map((week) => ({
    ...week,
    sessions: week.sessions.map(sessionFromWire),
  })),
});

export const blockFromWire = (wire: WireBlockDraft): readonly DraftWeek[] =>
  wire.weeks.map((week) => ({
    ...week,
    sessions: week.sessions.map(sessionFromWire),
  }));

const lengthToWire = (
  length: StepLength
): Pick<WireStep, "amount" | "length"> =>
  StepLengthSchema.match(length, {
    Distance: ({ meters }) => ({ amount: meters, length: "meters" as const }),
    Time: ({ seconds }) => ({ amount: seconds, length: "seconds" as const }),
    UntilLap: () => ({ amount: 0, length: "untilLap" as const }),
  });

const targetToWire = (
  target: StepTarget
): Pick<WireStep, "high" | "low" | "target"> =>
  StepTargetSchema.match(target, {
    Effort: ({ label }) => ({ high: 0, low: 0, target: label }),
    HeartRate: ({ high, low }) => ({ high, low, target: "heartRate" as const }),
    Open: () => ({ high: 0, low: 0, target: "open" as const }),
    Power: ({ high, low }) => ({ high, low, target: "power" as const }),
    Speed: ({ high, low }) => ({ high, low, target: "speed" as const }),
  });

const stepToWire = (step: Step): WireStep => ({
  intent: step.intent,
  name: step.name,
  ...lengthToWire(step.length),
  ...targetToWire(step.target),
});

const blocksToWire = (entries: readonly StepEntry[]): readonly WireBlock[] => {
  const blocks: WireBlock[] = [];
  let pass: WireStep[] = [];

  for (const entry of entries) {
    if (isRepeat(entry)) {
      if (pass.length > 0) {
        blocks.push({ steps: pass, times: 1 });
        pass = [];
      }

      blocks.push({ steps: entry.steps.map(stepToWire), times: entry.times });
    } else {
      pass.push(stepToWire(entry));
    }
  }

  if (pass.length > 0) {
    blocks.push({ steps: pass, times: 1 });
  }

  return blocks;
};

export const sessionToWire = (session: DraftSession): WireSession => ({
  day: session.day,
  description: session.description,
  durationMinutes: session.durationMinutes,
  kind: session.kind,
  sport: session.sport,
  steps: blocksToWire(session.steps),
  title: session.title,
});
