import { defineContract } from "@rat-stack/capability/contract";
import { Schema } from "effect";

import { AccountStatusSchema, EmailSchema } from "./coaching/account.js";
import { CoachReplySchema, CoachTurnInputSchema } from "./coaching/chat.js";
import {
  ChatLimitReached,
  CoachUnavailable,
  NoBlockLeft,
  PlanNotActive,
  PlanNotReady,
  PlanStoreUnavailable,
  SignInLinkInvalid,
  SignInThrottled,
  SignInUnavailable,
  SuuntoConnectionFailed,
  SuuntoNotConnected,
  TrainingHistoryUnavailable,
  UnknownPlan,
  UnknownSession,
} from "./coaching/errors.js";
import { PlanProgressSchema } from "./coaching/plan-progress-schema.js";
import { CheckInSchema, PlanRecordSchema } from "./coaching/plan-record.js";
import {
  SUMMARY_MAX_WEEKS,
  TrainingSummarySchema,
} from "./coaching/training-summary.js";
import {
  PlanIdSchema,
  SessionIdSchema,
  TrainingGoalSchema,
} from "./coaching/training.js";
import { WorkoutFileSchema } from "./coaching/workout-files.js";
import { FileStatsError, FileStatsSchema } from "./stats.js";

export { FileStatsError, FileStatsSchema } from "./stats.js";

export const inspectFileContract = defineContract("inspectFile", {
  annotations: { idempotent: true, readOnly: true },
  description: "Count bytes, characters, words, and lines in a file",
  failure: FileStatsError,
  input: Schema.Struct({
    path: Schema.String.annotate({ description: "File to inspect" }),
  }),
  output: FileStatsSchema,
});

export {
  ChatLimitReached,
  CoachUnavailable,
  NoBlockLeft,
  PlanNotActive,
  PlanNotReady,
  PlanRejected,
  PlanStoreUnavailable,
  SignInLinkInvalid,
  SignInThrottled,
  SignInUnavailable,
  SuuntoConnectionFailed,
  SuuntoNotConnected,
  TrainingHistoryUnavailable,
  UnknownPlan,
  UnknownSession,
} from "./coaching/errors.js";

export {
  DatedSessionSchema,
  WorkoutFileSchema,
  type DatedSession,
  type WorkoutFile,
} from "./coaching/workout-files.js";

export {
  AccountSchema,
  AccountStatusSchema,
  EMAIL_MAX_LENGTH,
  EmailSchema,
  SIGN_IN_VERIFY_PATH,
  SIGN_OUT_PATH,
  SessionCookiesSchema,
  type Account,
  type AccountStatus,
  type Email,
  type SessionCookies,
} from "./coaching/account.js";

export {
  SuuntoConnectionFailureSchema,
  type SuuntoConnectionFailure,
} from "./coaching/suunto-connection-failed.js";

export {
  CHAT_TEXT_MAX,
  ChatEntrySchema,
  ChoicesBlockSchema,
  CoachBlockSchema,
  CoachReplySchema,
  CoachTurnInputSchema,
  DatePickBlockSchema,
  GoalCardBlockSchema,
  NextBlockCardBlockSchema,
  NumberPickBlockSchema,
  TRANSCRIPT_MAX_ENTRIES,
  TranscriptSchema,
  type ChatEntry,
  type CoachBlock,
  type CoachReply,
  type CoachTurnInput,
  type Transcript,
} from "./coaching/chat.js";

export {
  SUMMARY_MAX_WEEKS,
  TrainingSummarySchema,
  WeekTotalSchema,
  type TrainingSummary,
  type WeekTotal,
} from "./coaching/training-summary.js";

export {
  BlockStatusSchema,
  CHECK_IN_MAX,
  CheckInSchema,
  PlanBlockSchema,
  PlanFailureReasonSchema,
  PlanRecordSchema,
  PlanRoleSchema,
  PlanStatusSchema,
  firstBlock,
  type BlockStatus,
  type CheckIn,
  type PlanBlock,
  type PlanRole,
} from "./coaching/plan-record.js";

export {
  PlanViolationSchema,
  StepProblemSchema,
  detailedWeekCount,
  type StepProblem,
} from "./coaching/plan-rules.js";

export {
  WireBlockDraftSchema,
  WireBlockSchema,
  WirePlanDraftSchema,
  WireSessionSchema,
  WireStepSchema,
  type WireBlock,
  type WireBlockDraft,
  type WirePlanDraft,
  type WireSession,
  type WireStep,
} from "./coaching/session-wire.js";

export { datedSessions, sessionDate } from "./coaching/session-dates.js";

export {
  PlanProgressSchema,
  SessionProgressSchema,
  SessionStateSchema,
  type PlanProgress,
  type SessionProgress,
  type SessionState,
} from "./coaching/plan-progress-schema.js";

export {
  blockInProgress,
  nextBlock,
  type BlockRange,
} from "./coaching/next-block.js";

export {
  blockFromWire,
  draftFromWire,
  sessionFromWire,
  sessionToWire,
} from "./coaching/session-from-wire.js";

export {
  AthleteIdSchema,
  DraftSessionSchema,
  DraftWeekSchema,
  EffortLabelSchema,
  expandedSteps,
  isRepeat,
  stepSeconds,
  stepsOf,
  IdentifiedDraftSchema,
  IsoDateSchema,
  MAX_DETAILED_WEEKS,
  MAX_GOAL_WEEKS,
  PlanDraftSchema,
  PlanIdSchema,
  PlanOutlineSchema,
  PlanPhaseSchema,
  PlanWeekSchema,
  PlannedSessionSchema,
  RepeatSchema,
  SessionIdSchema,
  SessionKindSchema,
  SportSchema,
  StepEntrySchema,
  StepIntentSchema,
  StepLengthSchema,
  StepSchema,
  StepTargetSchema,
  TrainingGoalSchema,
  TrainingHistorySchema,
  WorkoutSchema,
  type AthleteId,
  type DraftSession,
  type DraftWeek,
  type EffortLabel,
  type IdentifiedDraft,
  type PlanDraft,
  type PlanId,
  type PlanOutline,
  type PlanPhase,
  type PlanWeek,
  type PlannedSession,
  type Repeat,
  type SessionId,
  type Sport,
  type Step,
  type StepEntry,
  type StepIntent,
  type StepLength,
  type StepTarget,
  type TrainingGoal,
  type TrainingHistoryData,
  type Workout,
} from "./coaching/training.js";

export const PLAN_LIST_LIMIT = 20;

export const requestPlanContract = defineContract("requestPlan", {
  annotations: { openWorld: true },
  description:
    "Start drafting a training plan from the athlete's recent Suunto history and a goal",
  failure: Schema.Union([SuuntoNotConnected, PlanStoreUnavailable]),
  input: TrainingGoalSchema,
  output: PlanRecordSchema,
});

export const readPlanContract = defineContract("readPlan", {
  annotations: { idempotent: true, readOnly: true },
  description: "Read one training plan and its drafting status",
  failure: Schema.Union([UnknownPlan, PlanStoreUnavailable]),
  input: Schema.Struct({ planId: PlanIdSchema }),
  output: PlanRecordSchema,
});

export const listPlansContract = defineContract("listPlans", {
  annotations: { idempotent: true, readOnly: true },
  description: `List the athlete's ${PLAN_LIST_LIMIT} most recent training plans`,
  failure: PlanStoreUnavailable,
  input: Schema.Struct({}),
  output: Schema.Array(PlanRecordSchema),
});

export const PLANS_PATH = "/plans";

export const PLAN_ARCHIVE_TYPE = "application/zip";

export const WORKOUT_FILE_TYPE = "application/vnd.ant.fit";

export const planDownloadPath = (planId: string) =>
  `${PLANS_PATH}/${encodeURIComponent(planId)}/download`;

export const sessionFilePath = (planId: string, sessionId: string) =>
  `${PLANS_PATH}/${encodeURIComponent(planId)}/sessions/${encodeURIComponent(sessionId)}.fit`;

export const exportPlanContract = defineContract("exportPlan", {
  annotations: { idempotent: true, readOnly: true },
  description:
    "Export a ready plan's detailed sessions as FIT workout files: one session as a .fit file, or every session in a ZIP",
  failure: Schema.Union([
    UnknownPlan,
    UnknownSession,
    PlanNotReady,
    PlanStoreUnavailable,
  ]),
  input: Schema.Struct({
    planId: PlanIdSchema,
    sessionId: Schema.optionalKey(SessionIdSchema).annotate({
      description: "One session to export; without it, the whole plan",
    }),
  }),
  output: WorkoutFileSchema,
});

export const activatePlanContract = defineContract("activatePlan", {
  annotations: { idempotent: true },
  description:
    "Make one ready plan the athlete's active plan; the plan that was active becomes a draft",
  failure: Schema.Union([UnknownPlan, PlanNotReady, PlanStoreUnavailable]),
  input: Schema.Struct({ planId: PlanIdSchema }),
  output: PlanRecordSchema,
});

export const requestNextBlockContract = defineContract("requestNextBlock", {
  annotations: { openWorld: true },
  description:
    "Start detailing the next block (at most 4 weeks, inside one phase) of the athlete's active plan from their check-in and recent Suunto training",
  failure: Schema.Union([
    UnknownPlan,
    PlanNotReady,
    PlanNotActive,
    NoBlockLeft,
    SuuntoNotConnected,
    PlanStoreUnavailable,
  ]),
  input: Schema.Struct({ checkIn: CheckInSchema, planId: PlanIdSchema }),
  output: PlanRecordSchema,
});

export const planProgressContract = defineContract("planProgress", {
  annotations: { idempotent: true, openWorld: true, readOnly: true },
  description:
    "Mark each session of the athlete's active plan done, missed, or upcoming, by matching Suunto workouts on the same date and sport",
  failure: Schema.Union([
    UnknownPlan,
    PlanNotActive,
    SuuntoNotConnected,
    TrainingHistoryUnavailable,
    PlanStoreUnavailable,
  ]),
  input: Schema.Struct({ planId: PlanIdSchema }),
  output: PlanProgressSchema,
});

export const suuntoStatusContract = defineContract("suuntoStatus", {
  annotations: { idempotent: true, readOnly: true },
  description: "Report whether a Suunto account is connected",
  failure: Schema.Never,
  input: Schema.Struct({}),
  output: Schema.Struct({ connected: Schema.Boolean }),
});

export const trainingSummaryContract = defineContract("trainingSummary", {
  annotations: { openWorld: true, readOnly: true },
  description:
    "Sum the athlete's recent Suunto training per week (Monday start): minutes, sessions, and sports",
  failure: Schema.Union([SuuntoNotConnected, TrainingHistoryUnavailable]),
  input: Schema.Struct({
    weeks: Schema.Int.check(
      Schema.isBetween({ maximum: SUMMARY_MAX_WEEKS, minimum: 1 })
    ).annotate({
      description: `How many recent weeks to sum, ending today: 1 to ${SUMMARY_MAX_WEEKS}`,
    }),
  }),
  output: TrainingSummarySchema,
});

export const coachTurnContract = defineContract("coachTurn", {
  annotations: { openWorld: true, readOnly: true },
  description:
    "Answer the athlete's next chat message as their training coach; with no message, open the chat",
  failure: Schema.Union([
    SuuntoNotConnected,
    ChatLimitReached,
    CoachUnavailable,
  ]),
  input: CoachTurnInputSchema,
  output: CoachReplySchema,
});

const isWebUrl = (input: string) =>
  URL.canParse(input) && ["http:", "https:"].includes(new URL(input).protocol);

export const connectSuuntoContract = defineContract("connectSuunto", {
  annotations: { openWorld: true },
  description:
    "Start connecting the athlete's Suunto account and return the Suunto sign-in URL",
  failure: SuuntoConnectionFailed,
  input: Schema.Struct({
    callbackUrl: Schema.String.check(
      Schema.makeFilter(isWebUrl, { description: "an http or https URL" })
    ).annotate({
      description: "Where Suunto sends the athlete back after sign-in",
    }),
  }),
  output: Schema.Struct({ authorizeUrl: Schema.String }),
});

export const completeSuuntoConnectionContract = defineContract(
  "completeSuuntoConnection",
  {
    annotations: { openWorld: true },
    description:
      "Finish connecting Suunto with the code and state Suunto returned to the callback",
    failure: SuuntoConnectionFailed,
    input: Schema.Struct({
      code: Schema.NonEmptyString.check(Schema.isMaxLength(4096)),
      state: Schema.NonEmptyString.check(Schema.isMaxLength(256)),
    }),
    output: Schema.Struct({ connected: Schema.Literal(true) }),
  }
);

export const disconnectSuuntoContract = defineContract("disconnectSuunto", {
  annotations: { destructive: true, idempotent: true, openWorld: true },
  description: "Revoke and forget the athlete's Suunto connection",
  failure: SuuntoConnectionFailed,
  input: Schema.Struct({}),
  output: Schema.Struct({ connected: Schema.Literal(false) }),
});

export const requestSignInLinkContract = defineContract("requestSignInLink", {
  annotations: { openWorld: true },
  description:
    "Email a single-use sign-in link to an address; the reply is the same whether or not the address has an account",
  failure: Schema.Union([SignInThrottled, SignInUnavailable]),
  input: Schema.Struct({ email: EmailSchema }),
  output: Schema.Struct({
    expiresInMinutes: Schema.Int,
    sent: Schema.Literal(true),
  }),
});

export const accountStatusContract = defineContract("accountStatus", {
  annotations: { idempotent: true, readOnly: true },
  description: "Report whether the caller is signed in, and as which email",
  failure: Schema.Never,
  input: Schema.Struct({}),
  output: AccountStatusSchema,
});

export const completeSignInContract = defineContract("completeSignIn", {
  annotations: { openWorld: true },
  description:
    "Finish signing in with the token from an emailed link; the session cookies go to the request's cookie jar, never into this output",
  failure: Schema.Union([
    SignInLinkInvalid,
    SignInThrottled,
    SignInUnavailable,
  ]),
  input: Schema.Struct({
    token: Schema.NonEmptyString.check(Schema.isMaxLength(256)),
  }),
  output: Schema.Struct({ signedIn: Schema.Literal(true) }),
});

export const signOutContract = defineContract("signOut", {
  annotations: { destructive: true, idempotent: true },
  description:
    "End the caller's session; the cookies that clear it go to the request's cookie jar",
  failure: SignInUnavailable,
  input: Schema.Struct({}),
  output: Schema.Struct({ signedIn: Schema.Literal(false) }),
});

export const accountContracts = [
  requestSignInLinkContract,
  accountStatusContract,
] as const;

export const coachingContracts = [
  requestPlanContract,
  readPlanContract,
  listPlansContract,
  activatePlanContract,
  requestNextBlockContract,
  planProgressContract,
  suuntoStatusContract,
  trainingSummaryContract,
  coachTurnContract,
] as const;

export type { PlanFailureReason, PlanRecord } from "./coaching/plan-record.js";

export type { PlanViolation } from "./coaching/plan-rules.js";
