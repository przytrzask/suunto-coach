import { DateTime } from "effect";

import type { PlanRecord } from "./plan-record.js";
import { BlockStatusSchema } from "./plan-record.js";
import type { DatedSession } from "./workout-files.js";

export const sessionDate = (
  startsOn: string,
  week: number,
  day: number
): string =>
  DateTime.formatIsoDateUtc(
    DateTime.add(DateTime.makeUnsafe(`${startsOn}T00:00:00Z`), {
      days: (week - 1) * 7 + (day - 1),
    })
  );

export const datedSessions = (
  record: Pick<PlanRecord, "blocks" | "goal">
): readonly DatedSession[] =>
  record.blocks
    .filter((block) => BlockStatusSchema.guards.Ready(block.status))
    .flatMap((block) => block.weeks)
    .flatMap((week) =>
      week.sessions.map((session) => ({
        ...session,
        date: sessionDate(record.goal.startsOn, week.week, session.day),
      }))
    )
    .toSorted((left, right) => left.date.localeCompare(right.date));
