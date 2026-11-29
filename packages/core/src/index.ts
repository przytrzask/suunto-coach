export { AppConfig } from "./app-config.js";

export {
  ConfigService,
  type ConfigValues,
  type ServiceClass,
} from "./config-service.js";

export { FileInspector } from "./file-inspector.js";

export { inspectFileContract } from "./contracts.js";

export { capabilities, inspectFile } from "./inspect-file.js";

export {
  inspectMachine,
  runInspectMachine,
  type InspectOutcome,
} from "./inspect-machine.js";

export {
  FileStatsError,
  FileStatsSchema,
  formatFileStats,
  summarizeBytes,
  summarizeText,
  type FileStats,
} from "./stats.js";

export { coachingCapabilities } from "./coaching/capabilities.js";

export {
  accountCapabilities,
  accountStatus,
  completeSignIn,
  requestSignInLink,
  signOut,
} from "./coaching/sign-in-capabilities.js";

export {
  listPlans,
  readPlan,
  requestPlan,
  suuntoStatus,
  trainingSummary,
} from "./coaching/coaching.js";

export { coachTurn, runTurn } from "./coaching/chat-turn.js";

export { CoachChatConfig } from "./coaching/chat-config.js";

export { COACH_CHAT_SYSTEM, toPrompt } from "./coaching/chat-prompt.js";

export { coachTools } from "./coaching/chat-tools.js";

export { coachFailure } from "./coaching/coach-failure.js";

export { weeklyTotals } from "./coaching/training-summary.js";

export {
  Coach,
  CurrentAccount,
  CurrentAthlete,
  PlanRuns,
  PlanStore,
  SessionCookieJar,
  SignIn,
  SignInCaller,
  SuuntoLink,
  TrainingHistory,
  WorkoutFiles,
  type Caller,
  type SuuntoGrant,
} from "./coaching/ports.js";

export {
  completeSuuntoConnection,
  connectSuunto,
  disconnectSuunto,
  suuntoConnectionCapabilities,
} from "./coaching/suunto-connection.js";

export { exportPlan, planFileCapabilities } from "./coaching/export-plan.js";

export { activatePlan, requestNextBlock } from "./coaching/plan-blocks.js";

export { matchSessions, planProgress } from "./coaching/plan-progress.js";

export {
  blockMachine,
  blockOutcome,
  recentWeeklyMinutes,
  runBlockMachine,
  type BlockOutcome,
} from "./coaching/block-machine.js";

export { PlanJobSchema, type PlanJob } from "./coaching/plan-job.js";

export type { BlockRequest } from "./coaching/coach.js";

export {
  identifyDraft,
  planMachine,
  planOutcome,
  runPlanMachine,
  type PlanOutcome,
} from "./coaching/plan-machine.js";

export {
  baselineWeeklyMinutes,
  checkBlock,
  checkPlan,
  sessionViolations,
  TargetBoundsSchema,
  type TargetBounds,
  detailedWeekCount,
  phaseAllowedMinutes,
  PlanPolicySchema,
  type PlanPolicy,
  type PlanViolation,
} from "./coaching/plan-rules.js";

export type { PlanFailureReason, PlanRecord } from "./coaching/plan-record.js";

export { CoachingConfig } from "./coaching/coaching-config.js";

export { localPlanRunsLayer } from "./coaching/local-plan-runs.js";

export {
  pendingBlock,
  planRunSettings,
  runBlock,
  runPlan,
} from "./coaching/plan-run.js";

export { memoryPlanStoreLayer } from "./coaching/memory-plan-store.js";

export {
  CoachUnavailable,
  NoBlockLeft,
  PlanNotActive,
  PlanNotReady,
  PlanRejected,
  PlanStoreUnavailable,
  SuuntoConnectionFailed,
  SuuntoNotConnected,
  TrainingHistoryUnavailable,
  UnknownPlan,
  UnknownSession,
} from "./coaching/errors.js";
