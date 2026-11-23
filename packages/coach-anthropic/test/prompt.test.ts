import { describe, expect, it } from "@effect/vitest";
import { PlanViolationSchema } from "@rat-stack/core/contracts";
import { DateTime, Schema } from "effect";

import { coachPrompt, weeklyTotals } from "../src/prompt.js";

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

const PromptRequest = Schema.Struct({
  rejected: Schema.Array(PlanViolationSchema).check(Schema.isMaxLength(6)),
  weeks: Schema.Int.check(Schema.isBetween({ maximum: 52, minimum: 1 })),
});

describe("plan prompt", () => {
  it.prop(
    "asks for phases over the whole goal, detail for its first weeks, and lists every broken rule",
    { request: PromptRequest },
    ({ request }) => {
      const prompt = coachPrompt({
        baselineMinutes: 120,
        goal: {
          daysPerWeek: 4,
          notes: "",
          sports: ["swim", "ride", "run"],
          startsOn: "2027-01-04",
          title: "Ironman",
          weeks: request.weeks,
        },
        history: { from: "2026-12-07", to: "2027-01-04", workouts: [] },
        rampRatio: 0.1,
        rejected: request.rejected,
      });

      const detailed = Math.min(request.weeks, 4);

      expect(prompt).toContain(`covering weeks 1 to ${request.weeks} in order`);
      expect(prompt).toContain(
        `exactly ${detailed} ${detailed === 1 ? "week" : "weeks"}, weeks 1 to ${detailed}`
      );
      expect(
        prompt
          .split("Fix every one:")
          .slice(1)
          .join("")
          .split("\n")
          .filter((line) => line.startsWith("- "))
      ).toHaveLength(request.rejected.length);
    },
    { arbitrary: { runs: 300 } }
  );
});
