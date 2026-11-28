import { describe, expect, it } from "@effect/vitest";
import { PlanViolationSchema } from "@rat-stack/core/contracts";
import { Schema } from "effect";

import { coachPrompt } from "../src/prompt.js";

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
