import type {
  DraftSession,
  DraftWeek,
  Step,
  StepLength,
  StepTarget,
} from "@rat-stack/core/contracts";
import {
  StepLengthSchema,
  StepTargetSchema,
  isRepeat,
} from "@rat-stack/core/contracts";

const percent = (fraction: number) => Math.round(fraction * 100);

const range = ({ high, low }: { high: number; low: number }) =>
  percent(low) === percent(high)
    ? `${percent(low)}%`
    : `${percent(low)}–${percent(high)}%`;

export const targetText = (target: StepTarget): string =>
  StepTargetSchema.match(target, {
    Effort: ({ label }) => label,
    HeartRate: (fractions) => `${range(fractions)} max HR`,
    Open: () => "open",
    Power: (fractions) => `${range(fractions)} FTP`,
    Speed: (fractions) => `${range(fractions)} threshold speed`,
  });

const durationText = (seconds: number) => {
  if (seconds % 60 === 0) {
    return `${seconds / 60} min`;
  }

  return seconds < 60
    ? `${seconds} s`
    : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

const distanceText = (meters: number) =>
  meters >= 1000 && meters % 100 === 0 ? `${meters / 1000} km` : `${meters} m`;

export const lengthText = (length: StepLength): string =>
  StepLengthSchema.match(length, {
    Distance: ({ meters }) => distanceText(meters),
    Time: ({ seconds }) => durationText(seconds),
    UntilLap: () => "until lap",
  });

const stepText = (step: Step) =>
  `${lengthText(step.length)} @ ${targetText(step.target)}`;

const isWork = (step: Step) => step.intent === "work";

export const mainTargetText = (session: DraftSession): string => {
  const repeat = session.steps
    .filter(isRepeat)
    .find((entry) => entry.steps.some(isWork));

  const repeatedWork = repeat?.steps.find(isWork);

  if (repeat !== undefined && repeatedWork !== undefined) {
    return `${repeat.times}×${stepText(repeatedWork)}`;
  }

  const single = session.steps.filter(
    (entry): entry is Step => !isRepeat(entry)
  );

  const work = single.find(isWork) ?? single[0];

  return work === undefined ? "" : targetText(work.target);
};

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const shortDate = (isoDate: string) => {
  const [, month, day] = isoDate.split("-").map(Number);

  return `${day ?? ""} ${MONTHS[(month ?? 1) - 1] ?? ""}`;
};

export const weekMinutesOf = (week: DraftWeek) =>
  week.sessions.reduce((total, session) => total + session.durationMinutes, 0);

export const clockHours = (minutes: number) =>
  `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
