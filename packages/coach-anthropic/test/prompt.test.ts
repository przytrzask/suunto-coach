import { describe, expect, it } from "@effect/vitest";
import { DateTime, Schema } from "effect";

import { weeklyTotals } from "../src/prompt.js";

const Workouts = Schema.Array(
  Schema.Struct({
    dayOffset: Schema.Int.check(Schema.isBetween({ maximum: 120, minimum: 0 })),
    seconds: Schema.Int.check(
      Schema.isBetween({ maximum: 18_000, minimum: 60 })
    ),
  })
).check(Schema.isMaxLength(80));

const START = DateTime.makeUnsafe("2026-07-01T00:00:00Z");

describe("weekly history summary", () => {
  it.prop(
    "keeps every session and minute, groups by Monday, and sorts the weeks",
    { generated: Workouts },
    ({ generated }) => {
      const workouts = generated.map((workout) => ({
        durationSeconds: workout.seconds,
        sport: "run" as const,
        startedOn: DateTime.formatIsoDateUtc(
          DateTime.add(START, { days: workout.dayOffset })
        ),
      }));

      const totals = weeklyTotals({
        from: "2026-07-01",
        to: "2026-11-01",
        workouts,
      });

      let minutes = 0;
      let sessions = 0;

      for (const week of totals) {
        minutes += week.minutes;
        sessions += week.sessions;
        expect(
          DateTime.getPartUtc(
            DateTime.makeUnsafe(`${week.weekStarting}T00:00:00Z`),
            "weekDay"
          )
        ).toBe(1);
      }

      let expectedMinutes = 0;

      for (const workout of workouts) {
        expectedMinutes += Math.round(workout.durationSeconds / 60);
      }

      expect(sessions).toBe(workouts.length);
      expect(minutes).toBe(expectedMinutes);
      expect(totals.map((week) => week.weekStarting)).toStrictEqual(
        totals.map((week) => week.weekStarting).toSorted()
      );
    },
    { arbitrary: { runs: 300 } }
  );
});
