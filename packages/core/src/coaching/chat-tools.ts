import { toToolkit } from "@rat-stack/capability/toolkit";

import { listPlans, trainingSummary } from "./coaching.js";

export const coachTools = toToolkit([trainingSummary, listPlans], {
  failureMode: "return",
});
