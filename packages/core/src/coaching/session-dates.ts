import { DateTime } from "effect";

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
