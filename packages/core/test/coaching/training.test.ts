import { describe, expect, it } from "@effect/vitest";
import { DateTime, Schema } from "effect";

import {
  SportSchema,
  TrainingGoalSchema,
} from "../../src/coaching/training.js";
import { GeneratedGoal, goalFrom } from "./fixtures.js";

const isGoal = Schema.is(TrainingGoalSchema);

const plusDays = (isoDate: string, days: number) =>
  DateTime.formatIsoDateUtc(
    DateTime.add(DateTime.makeUnsafe(`${isoDate}T00:00:00Z`), { days })
  );

describe("training goal", () => {
  it.prop(
    "accepts a race date only inside the plan's last week",
    {
      generatedGoal: GeneratedGoal,
      offset: Schema.Int.check(
        Schema.isBetween({ maximum: 380, minimum: -14 })
      ),
    },
    ({ generatedGoal, offset }) => {
      const goal = goalFrom(generatedGoal);
      const lastWeekStart = (goal.weeks - 1) * 7;

      expect(isGoal({ ...goal, raceOn: plusDays(goal.startsOn, offset) })).toBe(
        offset >= lastWeekStart && offset < lastWeekStart + 7
      );
    },
    { arbitrary: { runs: 500 } }
  );

  it.prop(
    "accepts a list of sports only when it is not empty and no sport repeats",
    {
      generatedGoal: GeneratedGoal,
      sports: Schema.Array(SportSchema).check(Schema.isMaxLength(8)),
    },
    ({ generatedGoal, sports }) => {
      const goal = goalFrom(generatedGoal);

      expect(isGoal({ ...goal, sports })).toBe(
        sports.length > 0 && new Set(sports).size === sports.length
      );
    },
    { arbitrary: { runs: 300 } }
  );

  it.prop(
    "accepts plans from 1 to 52 weeks",
    {
      generatedGoal: GeneratedGoal,
      weeks: Schema.Int.check(Schema.isBetween({ maximum: 80, minimum: -5 })),
    },
    ({ generatedGoal, weeks }) => {
      const goal = goalFrom(generatedGoal);

      expect(isGoal({ ...goal, weeks })).toBe(weeks >= 1 && weeks <= 52);
    },
    { arbitrary: { runs: 300 } }
  );
});
