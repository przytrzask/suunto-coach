import type {
  PlanFailureReason,
  PlanViolation,
} from "@rat-stack/core/contracts";
import {
  PlanFailureReasonSchema,
  PlanViolationSchema,
} from "@rat-stack/core/contracts";

import type { SignInNotice, SuuntoNotice } from "../../client/coach/model.js";

export const suuntoNoticeText: Record<SuuntoNotice, string> = {
  connected: "Suunto is connected.",
  denied: "The Suunto sign-in was cancelled, so nothing was connected.",
  disconnected: "Suunto is disconnected.",
  expired:
    "The Suunto sign-in expired or was already used. Click Connect Suunto to start again.",
  rejected:
    "Suunto refused the connection. Try again; if it repeats, tell us the time it happened.",
  unavailable: "Suunto could not be reached. Try again in a few minutes.",
};

export const signInNoticeText: Record<SignInNotice, string> = {
  expired:
    "That sign-in link has expired or was already used. Ask for a new one.",
  "signed-in": "You're signed in.",
  "signed-out": "You're signed out.",
  throttled:
    "Too many sign-in attempts. Wait a minute, then ask for a new link.",
  unavailable: "Sign-in is unavailable right now. Try again in a moment.",
};

export const accountCopy = {
  checking: "Checking your sign-in…",
  differentEmail: "Use a different email",
  emailLabel: "Email",
  emailPlaceholder: "you@example.com",
  linkSentText: (email: string, minutes: number) =>
    `We sent a sign-in link to ${email}. It works once, for ${minutes} minutes, on any device.`,
  linkSentTitle: "Check your inbox",
  send: "Email me a sign-in link",
  sending: "Sending…",
  signInText: "We email you a link. No password.",
  signInTitle: "Sign in",
  signOut: "Sign out",
  unreachable: "The coach server is unreachable. Reload the page to retry.",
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
    PhaseRampTooSteep: ({ allowedMinutes, phase, receivedMinutes }) =>
      `The ${phase} phase aims for up to ${receivedMinutes} min a week, more than your recent training supports by then (limit ${allowedMinutes}).`,
    PhasesDontCoverPlan: ({ expectedWeeks, gapOrOverlapAt }) =>
      `The phases skip or repeat week ${gapOrOverlapAt} of ${expectedWeeks}.`,
    RampTooSteep: ({ allowedMinutes, receivedMinutes, week }) =>
      `Week ${week} jumps to ${receivedMinutes} min (limit ${allowedMinutes}).`,
    StepTargetOutOfBounds: ({ high, low, max, min, title, week }) =>
      `Week ${week}, "${title}": a target of ${Math.round(low * 100)}–${Math.round(high * 100)}% is outside ${Math.round(min * 100)}–${Math.round(max * 100)}%.`,
    StepsDontMatchDuration: ({ durationMinutes, stepMinutes, title, week }) =>
      `Week ${week}, "${title}": the steps add up to ${stepMinutes} min, not ${durationMinutes}.`,
    StepsUnfitForWatch: ({ title, week }) =>
      `Week ${week}, "${title}": its steps don't fit on a watch.`,
    TooManyTrainingDays: ({ allowed, received, week }) =>
      `Week ${week} trains ${received} days (you asked for ${allowed}).`,
    WeeksOutOfOrder: ({ week }) => `Week ${week} is out of order.`,
    WrongWeekCount: ({ expected, received }) =>
      `The plan details ${received} weeks, not ${expected}.`,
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

export const chatCopy = {
  composerLabel: "Message the coach",
  composerPlaceholder: "Tell the coach about your goal…",
  connectText:
    "Connect Suunto so the coach can read your last 4 weeks and build a plan that fits them.",
  connectTitle: "Your coach starts from your real training",
  failed: {
    notConnected:
      "Suunto is no longer connected. Connect it again, then try again.",
    timeout: "I didn't answer in time.",
    unavailable: "I couldn't answer that.",
  },
  limit:
    "This chat reached its message limit. Start a new chat, or create a plan from the last goal card.",
  note: "Enter to send · Shift+Enter for a new line · Every plan passes the safety rules before it is saved.",
  planDrafting: "Drafting your plan from your Suunto history…",
  planReady: "Your plan is ready.",
  send: "Send",
  thinking: "The coach is thinking…",
} as const;

export const moodLabel = {
  drafting: "Drafting your plan…",
  failed: "Something went wrong",
  idle: "Ready",
  ready: "Your plan is ready",
  thinking: "Thinking…",
} as const;

export const sidebarCopy = {
  chat: "Coach chat",
  coach: "Coach",
  label: "Coach and plans",
  newChat: "New chat",
  noPlans: "No plans yet.",
  openPlans: "Open plans",
  plans: "Your plans",
  suuntoConnected: "Suunto connected",
} as const;

export const downloadCopy = {
  plan: "Download plan (.zip)",
  planNote:
    "Every session detailed so far, one FIT workout each, named with its date.",
  session: ".fit",
  sessionLabel: (title: string, date: string) =>
    `Download ${title} on ${date} as a FIT workout`,
};

export const activationCopy = {
  active: "Active",
  activeNote:
    "This is the plan you follow. Its sessions are the ones to load on your watch.",
  start: "Start this plan",
  startNote:
    "Starting this plan makes it your active plan; the plan you follow now goes back to drafts.",
  starting: "Starting…",
};

export const blockCopy = {
  failed: (fromWeek: number, toWeek: number) =>
    `Weeks ${fromWeek}–${toWeek} could not be planned.`,
  planNext: "Plan next block",
  planning: (fromWeek: number, toWeek: number, phase: string) =>
    `Planning weeks ${fromWeek}–${toWeek}${phase === "" ? "" : ` (${phase})`} from your check-in and recent training…`,
};

export const progressCopy = {
  done: "Done",
  missed: "Missed",
  summary: (done: number, due: number) => `${done} of ${due} done`,
};
