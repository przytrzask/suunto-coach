import { describe, expect, it } from "@effect/vitest";
import { DateTime, Schema } from "effect";

import { matchSessions } from "../../src/coaching/plan-progress.js";
import { SessionIdSchema, SportSchema } from "../../src/coaching/training.js";
import type { Sport } from "../../src/coaching/training.js";

const TODAY = "2027-02-01";

const Offset = Schema.Int.check(Schema.isBetween({ maximum: 6, minimum: -6 }));

const Activity = Schema.Struct({ offset: Offset, sport: SportSchema });

const Activities = Schema.Array(Activity).check(Schema.isMaxLength(20));

const dayFrom = (offset: number) =>
  DateTime.formatIsoDateUtc(
    DateTime.add(DateTime.makeUnsafe(`${TODAY}T00:00:00Z`), { days: offset })
  );

const sessionId = (index: number) =>
  Schema.decodeSync(SessionIdSchema)(
    `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`
  );

const family = (sport: Sport) => (sport === "trail-run" ? "run" : sport);

const slot = (date: string, sport: Sport) => `${date} ${family(sport)}`;

const countBy = (keys: readonly string[]) => {
  const counts = new Map<string, number>();

  for (const key of keys) {
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return counts;
};

describe("plan progress", () => {
  it.prop(
    "marks as many sessions done per date and sport as there are workouts, never a future one, and every other past one missed",
    { planned: Activities, trained: Activities },
    ({ planned, trained }) => {
      const sessions = planned.map((activity, index) => ({
        date: dayFrom(activity.offset),
        id: sessionId(index),
        sport: activity.sport,
      }));

      const workouts = trained.map((activity) => ({
        sport: activity.sport,
        startedOn: dayFrom(activity.offset),
      }));

      const progress = matchSessions(sessions, workouts, TODAY);

      const workoutsPerSlot = countBy(
        workouts.map((workout) => slot(workout.startedOn, workout.sport))
      );

      const duePerSlot = countBy(
        sessions
          .filter((session) => session.date <= TODAY)
          .map((session) => slot(session.date, session.sport))
      );

      const donePerSlot = countBy(
        progress.sessions.flatMap((entry, index) => {
          const session = sessions[index];

          return entry.state === "done" && session !== undefined
            ? [slot(session.date, session.sport)]
            : [];
        })
      );

      expect(progress.sessions.map((entry) => entry.sessionId)).toStrictEqual(
        sessions.map((session) => session.id)
      );

      for (const [key, due] of duePerSlot) {
        expect(donePerSlot.get(key) ?? 0).toBe(
          Math.min(due, workoutsPerSlot.get(key) ?? 0)
        );
      }

      for (const [index, entry] of progress.sessions.entries()) {
        const date = sessions[index]?.date ?? "";

        expect(entry.state === "upcoming").toBe(
          date > TODAY || (date === TODAY && entry.state !== "done")
        );
      }

      expect(progress.due).toBe(
        progress.sessions.filter((entry) => entry.state !== "upcoming").length
      );
      expect(progress.done).toBe(
        progress.sessions.filter((entry) => entry.state === "done").length
      );
    },
    { arbitrary: { runs: 500 } }
  );
});
