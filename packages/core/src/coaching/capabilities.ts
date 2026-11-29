import { coachTurn } from "./chat-turn.js";
import {
  listPlans,
  readPlan,
  requestPlan,
  suuntoStatus,
  trainingSummary,
} from "./coaching.js";
import { activatePlan } from "./plan-blocks.js";

export const coachingCapabilities = [
  requestPlan,
  readPlan,
  listPlans,
  activatePlan,
  suuntoStatus,
  trainingSummary,
  coachTurn,
] as const;
