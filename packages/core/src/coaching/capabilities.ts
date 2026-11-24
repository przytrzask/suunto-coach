import { coachTurn } from "./chat-turn.js";
import {
  listPlans,
  readPlan,
  requestPlan,
  suuntoStatus,
  trainingSummary,
} from "./coaching.js";

export const coachingCapabilities = [
  requestPlan,
  readPlan,
  listPlans,
  suuntoStatus,
  trainingSummary,
  coachTurn,
] as const;
