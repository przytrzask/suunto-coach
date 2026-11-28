import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import type { StepProblem } from "../../src/coaching/plan-rules.js";
import {
  MAX_REPEAT_STEPS,
  MAX_REPEAT_TIMES,
  MAX_SESSION_ENTRIES,
  MAX_SESSION_TITLE,
  MAX_STEP_NAME,
  PlanViolationSchema,
  STEP_DURATION_TOLERANCE_SECONDS,
  sessionViolations,
} from "../../src/coaching/plan-rules.js";
import type {
  DraftSession,
  StepEntry,
  StepTarget,
} from "../../src/coaching/training.js";
import {
  RepeatSchema,
  StepLengthSchema,
  StepSchema,
  StepTargetSchema,
} from "../../src/coaching/training.js";
import { defaultTargets } from "./fixtures.js";

const { StepsUnfitForWatch, StepTargetOutOfBounds, StepsDontMatchDuration } =
  PlanViolationSchema.cases;

const policy = {
  baselineFloorMinutes: 90,
  baselineWeeks: 4,
  rampRatio: 0.1,
  targets: defaultTargets,
};

const easy = StepTargetSchema.cases.Effort.make({ label: "easy" });

const timed = (seconds: number, target: StepTarget = easy, name = "Easy") =>
  StepSchema.make({
    intent: "work",
    length: StepLengthSchema.cases.Time.make({ seconds }),
    name,
    target,
  });

const sessionOf = (
  steps: readonly StepEntry[],
  durationMinutes: number,
  title = "Session"
): DraftSession => ({
  day: 2,
  description: "",
  durationMinutes,
  kind: "intervals",
  sport: "ride",
  steps,
  title,
});

const Seconds = Schema.Int.check(
  Schema.isBetween({ maximum: 1800, minimum: 1 })
);

const GeneratedBlock = Schema.Struct({
  seconds: Schema.Array(Seconds).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(4)
  ),
  times: Schema.Int.check(Schema.isBetween({ maximum: 10, minimum: 1 })),
});

interface Fractions {
  readonly high: number;
  readonly low: number;
}

const targetFor = {
  heartRate: (range: Fractions) => StepTargetSchema.cases.HeartRate.make(range),
  power: (range: Fractions) => StepTargetSchema.cases.Power.make(range),
  speed: (range: Fractions) => StepTargetSchema.cases.Speed.make(range),
};

const Fraction = Schema.Finite.check(
  Schema.isBetween({ maximum: 2, minimum: 0 })
);

describe("step rules", () => {
  it.prop(
    "flags a timed session whose steps miss its duration by more than the tolerance",
    {
      blocks: Schema.Array(GeneratedBlock).check(
        Schema.isMinLength(1),
        Schema.isMaxLength(5)
      ),
      offsetSeconds: Schema.Int.check(
        Schema.isBetween({ maximum: 600, minimum: -600 })
      ),
    },
    ({ blocks, offsetSeconds }) => {
      const steps = blocks.flatMap(({ seconds, times }): StepEntry[] =>
        times === 1
          ? seconds.map((each) => timed(each))
          : [
              RepeatSchema.make({
                steps: seconds.map((each) => timed(each)),
                times,
              }),
            ]
      );

      const total = blocks.reduce(
        (sum, { seconds, times }) =>
          sum + times * seconds.reduce((one, each) => one + each, 0),
        0
      );

      const durationMinutes = Math.max(
        1,
        Math.round((total + offsetSeconds) / 60)
      );

      const off =
        Math.abs(total - durationMinutes * 60) >
        STEP_DURATION_TOLERANCE_SECONDS;

      expect(
        sessionViolations(sessionOf(steps, durationMinutes), 3, policy)
      ).toStrictEqual(
        off
          ? [
              StepsDontMatchDuration.make({
                day: 2,
                durationMinutes,
                stepMinutes: Math.round(total / 60),
                title: "Session",
                week: 3,
              }),
            ]
          : []
      );
    },
    { arbitrary: { runs: 300 } }
  );

  it.prop(
    "flags a power, heart rate, or speed range outside its bounds or upside down",
    {
      high: Fraction,
      kind: Schema.Literals(["power", "heartRate", "speed"]),
      low: Fraction,
    },
    ({ high, kind, low }) => {
      const target = targetFor[kind]({ high, low });

      const bounds = defaultTargets[kind];
      const outside = low > high || low < bounds.min || high > bounds.max;

      expect(
        sessionViolations(sessionOf([timed(1800, target)], 30), 1, policy)
      ).toStrictEqual(
        outside
          ? [
              StepTargetOutOfBounds.make({
                day: 2,
                high,
                low,
                max: bounds.max,
                min: bounds.min,
                target: kind,
                title: "Session",
                week: 1,
              }),
            ]
          : []
      );
    },
    { arbitrary: { runs: 500 } }
  );

  it.prop(
    "flags each shape a watch cannot take",
    {
      inline: Schema.Int.check(Schema.isBetween({ maximum: 25, minimum: 0 })),
      nameLength: Schema.Int.check(
        Schema.isBetween({ maximum: 30, minimum: 1 })
      ),
      repeat: Schema.UndefinedOr(
        Schema.Struct({
          steps: Schema.Int.check(Schema.isBetween({ maximum: 8, minimum: 0 })),
          times: Schema.Int.check(
            Schema.isBetween({ maximum: 60, minimum: -2 })
          ),
        })
      ),
      seconds: Schema.Int.check(
        Schema.isBetween({ maximum: 600, minimum: -5 })
      ),
      titleLength: Schema.Int.check(
        Schema.isBetween({ maximum: 70, minimum: 0 })
      ),
    },
    ({ inline, nameLength, repeat, seconds, titleLength }) => {
      const step = timed(seconds, easy, "n".repeat(nameLength));

      const steps: StepEntry[] = [
        ...Array.from({ length: inline }, () => step),
        ...(repeat === undefined
          ? []
          : [
              RepeatSchema.make({
                steps: Array.from({ length: repeat.steps }, () => step),
                times: repeat.times,
              }),
            ]),
      ];

      const entries = inline + (repeat === undefined ? 0 : 1);
      const stepCount = inline + (repeat?.steps ?? 0);

      const expected: readonly (StepProblem | false)[] = [
        entries === 0 && "noSteps",
        entries > MAX_SESSION_ENTRIES && "tooManyEntries",
        repeat !== undefined &&
          (repeat.times < 1 || repeat.times > MAX_REPEAT_TIMES) &&
          "repeatTimes",
        repeat !== undefined &&
          (repeat.steps === 0 || repeat.steps > MAX_REPEAT_STEPS) &&
          "repeatSteps",
        stepCount > 0 && nameLength > MAX_STEP_NAME && "stepName",
        (titleLength === 0 || titleLength > MAX_SESSION_TITLE) && "title",
        stepCount > 0 && seconds <= 0 && "lengthNotPositive",
      ];

      const unfit = sessionViolations(
        sessionOf(steps, 30, "t".repeat(titleLength)),
        2,
        policy
      ).filter(PlanViolationSchema.guards.StepsUnfitForWatch);

      expect(unfit).toStrictEqual(
        expected.flatMap((problem) =>
          problem === false
            ? []
            : [
                StepsUnfitForWatch.make({
                  day: 2,
                  problem,
                  title: "t".repeat(titleLength),
                  week: 2,
                }),
              ]
        )
      );
    },
    { arbitrary: { runs: 500 } }
  );
});
