import { describe, expect, it } from "@effect/vitest";
import { PlanViolationSchema } from "@rat-stack/core/contracts";
import { Schema } from "effect";

import { blockPrompt, coachPrompt } from "../src/prompt.js";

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
        targets: {
          heartRate: { max: 1, min: 0.5 },
          power: { max: 1.5, min: 0.4 },
          speed: { max: 1.3, min: 0.5 },
        },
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

const BlockPromptRequest = Schema.Struct({
  fromWeek: Schema.Int.check(Schema.isBetween({ maximum: 48, minimum: 2 })),
  length: Schema.Int.check(Schema.isBetween({ maximum: 4, minimum: 1 })),
  rejected: Schema.Array(PlanViolationSchema).check(Schema.isMaxLength(6)),
  summary: Schema.NonEmptyString.check(Schema.isMaxLength(200)),
});

describe("block prompt", () => {
  it.prop(
    "asks for exactly the block's weeks, carries the check-in and the previous block, and lists every broken rule",
    { request: BlockPromptRequest },
    ({ request }) => {
      const toWeek = request.fromWeek + request.length - 1;

      const prompt = blockPrompt({
        block: { block: 3, fromWeek: request.fromWeek, phase: "Build", toWeek },
        checkIn: { summary: request.summary },
        goal: {
          daysPerWeek: 4,
          notes: "",
          sports: ["run"],
          startsOn: "2027-01-04",
          title: "Marathon",
          weeks: 52,
        },
        history: { from: "2027-01-04", to: "2027-02-01", workouts: [] },
        phases: [
          {
            focus: "Strength and threshold",
            fromWeek: 1,
            name: "Build",
            toWeek: 52,
            weeklyMinutes: { high: 400, low: 200 },
          },
        ],
        previousWeeks: [
          {
            focus: "Easy volume",
            sessions: [],
            week: request.fromWeek - 1,
          },
        ],
        rampRatio: 0.1,
        recentMinutes: 150,
        rejected: request.rejected,
        targets: {
          heartRate: { max: 1, min: 0.5 },
          power: { max: 1.5, min: 0.4 },
          speed: { max: 1.3, min: 0.5 },
        },
      });

      expect(prompt).toContain(
        `weeks ${request.fromWeek} to ${toWeek} of the Build phase`
      );
      expect(prompt).toContain(request.summary);
      expect(prompt).toContain(`- Week ${request.fromWeek - 1} (Easy volume)`);
      expect(prompt).toContain("Recent weekly training: 150 minutes");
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
