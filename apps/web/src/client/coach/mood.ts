import { PlanStatusSchema } from "@rat-stack/core/contracts";
import { Option, Schema } from "effect";

import { ChatEntry, Turn } from "./chat/model.js";
import type { CoachModel } from "./model.js";

export const MoodSchema = Schema.Literals([
  "idle",
  "thinking",
  "drafting",
  "ready",
  "failed",
]);

export type Mood = typeof MoodSchema.Type;

const latestPlanOutcome = (model: CoachModel): Option.Option<Mood> =>
  Option.fromNullishOr(
    model.chat.entries.findLast(
      (entry) => ChatEntry.guards.Plan(entry) || ChatEntry.guards.Athlete(entry)
    )
  ).pipe(
    Option.filter(ChatEntry.guards.Plan),
    Option.flatMap(({ record }) =>
      PlanStatusSchema.match(record.status, {
        Failed: () => Option.some<Mood>("failed"),
        Pending: () => Option.none(),
        Ready: () => Option.some<Mood>("ready"),
      })
    )
  );

export const coachMood = (model: CoachModel): Mood => {
  if (Turn.guards.Thinking(model.chat.turn)) {
    return "thinking";
  }

  if (
    model.plans.some((plan) => PlanStatusSchema.guards.Pending(plan.status))
  ) {
    return "drafting";
  }

  if (
    Turn.guards.Failed(model.chat.turn) ||
    Turn.guards.LimitReached(model.chat.turn)
  ) {
    return "failed";
  }

  return Option.getOrElse(latestPlanOutcome(model), (): Mood => "idle");
};
