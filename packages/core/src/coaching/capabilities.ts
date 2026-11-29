import { coachTurn } from "./chat-turn.js";
import {
  listPlans,
  readPlan,
  requestPlan,
  suuntoStatus,
  trainingSummary,
} from "./coaching.js";
import { activatePlan, requestNextBlock } from "./plan-blocks.js";

export const coachingCapabilities = [
  requestPlan,
  readPlan,
  listPlans,
  activatePlan,
  requestNextBlock,
  suuntoStatus,
  trainingSummary,
  coachTurn,
] as const;
