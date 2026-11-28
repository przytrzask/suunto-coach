import { describe, expect, it } from "@effect/vitest";
import { Decoder, Stream } from "@garmin/fitsdk";
import type { WorkoutStepMesg } from "@garmin/fitsdk";
import type { DatedSession, Step, StepEntry } from "@rat-stack/core/contracts";
import {
  DatedSessionSchema,
  StepIntentSchema,
  StepLengthSchema,
  StepTargetSchema,
  isRepeat,
} from "@rat-stack/core/contracts";
import { DateTime, Schema } from "effect";

import { encodeWorkout, workoutFileName } from "../src/fit-workout.js";

const Fraction = Schema.Finite.check(
  Schema.isBetween({ maximum: 1.6, minimum: 0.3 })
);

const fractionRange = { high: Fraction, low: Fraction };

const TestStep = Schema.TaggedStruct("Step", {
  intent: StepIntentSchema,
  length: Schema.TaggedUnion({
    Distance: {
      meters: Schema.Int.check(
        Schema.isBetween({ maximum: 20_000, minimum: 1 })
      ),
    },
    Time: {
      seconds: Schema.Int.check(
        Schema.isBetween({ maximum: 7200, minimum: 1 })
      ),
    },
    UntilLap: {},
  }),
  name: Schema.String.check(Schema.isMaxLength(24)),
  target: Schema.TaggedUnion({
    Effort: { label: Schema.Literals(["easy", "steady", "hard", "max"]) },
    HeartRate: fractionRange,
    Open: {},
    Power: fractionRange,
    Speed: fractionRange,
  }),
});

const TestRepeat = Schema.TaggedStruct("Repeat", {
  steps: Schema.Array(TestStep).check(Schema.isMaxLength(6)),
  times: Schema.Int.check(Schema.isBetween({ maximum: 50, minimum: 1 })),
});

const { date: _date, ...sessionFields } = DatedSessionSchema.fields;

const EPOCH = DateTime.makeUnsafe("2020-01-01T00:00:00Z");

const TestSession = Schema.Struct({
  ...sessionFields,
  steps: Schema.Array(Schema.Union([TestStep, TestRepeat])).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(20)
  ),
});

const DayOffset = Schema.Int.check(
  Schema.isBetween({ maximum: 3650, minimum: 0 })
);

const dated = (
  session: typeof TestSession.Type,
  dayOffset: number
): DatedSession => ({
  ...session,
  date: DateTime.formatIsoDateUtc(DateTime.add(EPOCH, { days: dayOffset })),
});

const sessionInput = { dayOffset: DayOffset, undated: TestSession };

const FIT_SPORT = {
  other: "generic",
  ride: "cycling",
  run: "running",
  strength: "training",
  swim: "swimming",
  "trail-run": "running",
} as const;

const FIT_INTENSITY = {
  cooldown: "cooldown",
  recover: "recovery",
  rest: "rest",
  warmup: "warmup",
  work: "active",
} as const;

const PERCENT_CEILING = { heartRate: 99, power: 999 } as const;

const percent = (fraction: number, ceiling: number) =>
  Math.min(ceiling, Math.round(fraction * 100));

const percentTarget = (
  kind: "heartRate" | "power",
  range: { readonly high: number; readonly low: number }
) => {
  const low = percent(range.low, PERCENT_CEILING[kind]);
  const high = percent(range.high, PERCENT_CEILING[kind]);

  return { high: Math.max(low, high), kind, low: Math.min(low, high) };
};

const watchStep = (step: Step) => ({
  intensity: FIT_INTENSITY[step.intent],
  length: StepLengthSchema.match(step.length, {
    Distance: ({ meters }) => ({ meters }),
    Time: ({ seconds }) => ({ seconds }),
    UntilLap: () => ({ open: true }),
  }),
  target: StepTargetSchema.match(step.target, {
    Effort: () => ({ kind: "open" }),
    HeartRate: (range) => percentTarget("heartRate", range),
    Open: () => ({ kind: "open" }),
    Power: (range) => percentTarget("power", range),
    Speed: () => ({ kind: "open" }),
  }),
});

const expectedEntries = (entries: readonly StepEntry[]) =>
  entries.flatMap((entry): unknown[] => {
    if (!isRepeat(entry)) {
      return [watchStep(entry)];
    }

    return entry.steps.length === 0
      ? []
      : [{ steps: entry.steps.map(watchStep), times: entry.times }];
  });

const decodedLength = (mesg: WorkoutStepMesg) => {
  if (mesg.durationType === "time") {
    return { seconds: mesg.durationTime };
  }

  if (mesg.durationType === "distance") {
    return { meters: mesg.durationDistance };
  }

  return { open: mesg.durationType === "open" };
};

const decodedTarget = (mesg: WorkoutStepMesg) => {
  if (mesg.targetType === "power") {
    return {
      high: mesg.customTargetPowerHigh,
      kind: "power",
      low: mesg.customTargetPowerLow,
    };
  }

  if (mesg.targetType === "heartRate") {
    return {
      high: mesg.customTargetHeartRateHigh,
      kind: "heartRate",
      low: mesg.customTargetHeartRateLow,
    };
  }

  return { kind: mesg.targetType };
};

const decodedStep = (mesg: WorkoutStepMesg) => ({
  intensity: mesg.intensity,
  length: decodedLength(mesg),
  target: decodedTarget(mesg),
});

const decodedEntries = (mesgs: readonly WorkoutStepMesg[]) => {
  const entries: unknown[] = [];
  let pending: WorkoutStepMesg[] = [];

  for (const mesg of mesgs) {
    if (mesg.durationType === "repeatUntilStepsCmplt") {
      const first = mesg.durationStep ?? 0;
      const start = pending.findIndex((step) => step.messageIndex === first);

      entries.push(...pending.slice(0, start).map(decodedStep), {
        steps: pending.slice(start).map(decodedStep),
        times: mesg.repeatSteps,
      });
      pending = [];
    } else {
      pending.push(mesg);
    }
  }

  return [...entries, ...pending.map(decodedStep)];
};

const decode = (bytes: Uint8Array) => {
  const decoder = new Decoder(Stream.fromByteArray(bytes));

  expect(decoder.isFIT()).toBe(true);
  expect(decoder.checkIntegrity()).toBe(true);

  const { errors, messages } = new Decoder(Stream.fromByteArray(bytes)).read();

  expect(errors).toStrictEqual([]);

  return messages;
};

describe("FIT workout files", () => {
  it.prop(
    "decode to the same sport, steps, lengths, % targets, and repeat counts",
    sessionInput,
    ({ dayOffset, undated }) => {
      const session = dated(undated, dayOffset);
      const messages = decode(encodeWorkout(session));
      const steps = messages.workoutStepMesgs ?? [];
      const [workout] = messages.workoutMesgs ?? [];
      const [fileId] = messages.fileIdMesgs ?? [];

      expect(fileId?.type).toBe("workout");
      expect(workout?.sport).toBe(FIT_SPORT[session.sport]);
      expect(workout?.numValidSteps).toBe(steps.length);
      expect(steps.map((step) => step.messageIndex)).toStrictEqual(
        steps.map((_, index) => index)
      );
      expect(decodedEntries(steps)).toStrictEqual(
        expectedEntries(session.steps)
      );
    },
    { arbitrary: { runs: 200 } }
  );

  it.prop(
    "carry speed and effort targets as text, since FIT speed targets are absolute",
    sessionInput,
    ({ dayOffset, undated }) => {
      const session = dated(undated, dayOffset);
      const steps = decode(encodeWorkout(session)).workoutStepMesgs ?? [];

      const sent = session.steps.flatMap((entry) =>
        isRepeat(entry) ? entry.steps : [entry]
      );

      const written = steps.filter(
        (step) => step.durationType !== "repeatUntilStepsCmplt"
      );

      for (const [index, step] of sent.entries()) {
        const mesg = written[index];

        StepTargetSchema.match(step.target, {
          Effort: ({ label }) => {
            expect(mesg?.wktStepName).toContain(label);
          },
          HeartRate: () => {
            expect(mesg?.notes).toContain("max HR");
          },
          Open: () => {
            expect(mesg?.targetType).toBe("open");
          },
          Power: () => {
            expect(mesg?.notes).toContain("FTP");
          },
          Speed: () => {
            expect(mesg?.notes).toContain("threshold speed");
          },
        });
      }
    },
    { arbitrary: { runs: 100 } }
  );

  it.prop(
    "name each file by date and an ASCII title a watch and ZIP tool both accept",
    sessionInput,
    ({ dayOffset, undated }) => {
      const session = dated(undated, dayOffset);
      const name = workoutFileName(session);

      expect(name.startsWith(`${session.date} `)).toBe(true);
      expect(name.endsWith(".fit")).toBe(true);
      expect(name).toMatch(/^[ -~]+$/u);
      expect(name).not.toMatch(/[\\/:*?"<>|,;]/u);
    },
    { arbitrary: { runs: 200 } }
  );
});
