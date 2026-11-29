import { coachTurn } from "./chat-turn.js";
import {
  listPlans,
  readPlan,
  requestPlan,
  suuntoStatus,
  trainingSummary,
} from "./coaching.js";
import { activatePlan, requestNextBlock } from "./plan-blocks.js";
import { planProgress } from "./plan-progress.js";

export const coachingCapabilities = [
  requestPlan,
  readPlan,
  listPlans,
  activatePlan,
  requestNextBlock,
  planProgress,
  suuntoStatus,
  trainingSummary,
  coachTurn,
] as const;
