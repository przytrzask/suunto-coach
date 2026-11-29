import { describe, expect, it } from "@effect/vitest";
import { DateTime, Schema } from "effect";

import {
  BlockStatusSchema,
  PlanBlockSchema,
} from "../../src/coaching/plan-record.js";
import { datedSessions } from "../../src/coaching/session-dates.js";
import { daysBetween } from "../../src/coaching/training.js";
import type { TrainingGoal } from "../../src/coaching/training.js";

const EPOCH = DateTime.makeUnsafe("2020-01-01T00:00:00Z");

const goalFor = (startOffsetDays: number, weeks: number): TrainingGoal => ({
  daysPerWeek: 3,
  notes: "",
  sports: ["run"],
  startsOn: DateTime.formatIsoDateUtc(
    DateTime.add(EPOCH, { days: startOffsetDays })
  ),
  title: "Generated goal",
  weeks,
});

const Blocks = Schema.Array(PlanBlockSchema).check(Schema.isMaxLength(3));

describe("session dates", () => {
  it.prop(
    "dates every Ready session in order, inside the goal's weeks, and skips blocks that are not Ready",
    {
      blocks: Blocks,
      startOffsetDays: Schema.Int.check(
        Schema.isBetween({ maximum: 3650, minimum: 0 })
      ),
    },
    ({ blocks, startOffsetDays }) => {
      const ready = blocks.filter((block) =>
        BlockStatusSchema.guards.Ready(block.status)
      );

      const weekNumbers = blocks.flatMap((block) =>
        block.weeks.map((week) => week.week)
      );

      const goal = goalFor(startOffsetDays, Math.max(1, ...weekNumbers));

      const dates = datedSessions({ blocks, goal }).map(
        (session) => session.date
      );

      expect(dates).toStrictEqual(dates.toSorted());
      expect(dates).toHaveLength(
        ready
          .flatMap((block) => block.weeks)
          .reduce((count, week) => count + week.sessions.length, 0)
      );

      for (const date of dates) {
        const offset = daysBetween(goal.startsOn, date);

        expect(offset).toBeGreaterThanOrEqual(0);
        expect(offset).toBeLessThan(goal.weeks * 7);
      }
    },
    { arbitrary: { runs: 200 } }
  );
});
