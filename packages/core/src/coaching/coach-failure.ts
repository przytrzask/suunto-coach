import type { AiError } from "effect/ai/AiError";

import { CoachUnavailable } from "./coach-unavailable.js";

const decodeReasons = new Set([
  "InvalidOutputError",
  "StructuredOutputError",
  "UnsupportedSchemaError",
]);

const transportReasons = new Set(["NetworkError"]);

const failurePhase = (error: AiError) => {
  if (decodeReasons.has(error.reason._tag)) {
    return "decode";
  }

  return transportReasons.has(error.reason._tag) ? "request" : "status";
};

export const coachFailure = (error: AiError) =>
  new CoachUnavailable({ cause: error, phase: failurePhase(error) });
