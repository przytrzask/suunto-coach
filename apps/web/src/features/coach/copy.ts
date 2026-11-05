import type {
  PlanFailureReason,
  PlanViolation,
} from "@rat-stack/core/contracts";
import {
  PlanFailureReasonSchema,
  PlanViolationSchema,
} from "@rat-stack/core/contracts";

export const eventLabels = {
  "10k": "10 km",
  "5k": "5 km",
  "general-fitness": "General fitness",
  "half-marathon": "Half marathon",
  marathon: "Marathon",
  "trail-race": "Trail race",
} as const;

export const dayNames = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
] as const;

const violationText = (violation: PlanViolation): string =>
  PlanViolationSchema.match(violation, {
    RampTooSteep: ({ allowedMinutes, receivedMinutes, week }) =>
      `Week ${week} jumps to ${receivedMinutes} min (limit ${allowedMinutes}).`,
    TooManyTrainingDays: ({ allowed, received, week }) =>
      `Week ${week} trains ${received} days (you asked for ${allowed}).`,
    WeeksOutOfOrder: ({ week }) => `Week ${week} is out of order.`,
    WrongWeekCount: ({ expected, received }) =>
      `The plan has ${received} weeks, not ${expected}.`,
  });

export const failureText = (reason: PlanFailureReason): readonly string[] =>
  PlanFailureReasonSchema.match(reason, {
    CoachUnavailable: () => [
      "The coach did not answer. Try again in a moment.",
    ],
    PlanRejected: ({ violations }) => [
      "The coach kept proposing plans that break the safety rules:",
      ...violations.map(violationText),
    ],
    SuuntoNotConnected: () => [
      "Suunto is not connected. Connect it and try again.",
    ],
    TrainingHistoryUnavailable: () => [
      "Suunto did not return your training history. Try again later.",
    ],
  });
