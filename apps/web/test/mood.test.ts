import { describe, expect, it } from "@effect/vitest";
import type { PlanRecord } from "@rat-stack/core/contracts";
import {
  AthleteIdSchema,
  PlanFailureReasonSchema,
  PlanIdSchema,
  PlanStatusSchema,
} from "@rat-stack/core/contracts";
import { Option, Schema } from "effect";

import { ChatEntry, Turn } from "../src/client/coach/chat/model.js";
import type { CoachModel } from "../src/client/coach/model.js";
import {
  Account,
  Connection,
  initialModel,
} from "../src/client/coach/model.js";
import { coachMood } from "../src/client/coach/mood.js";

const StatusTag = Schema.Literals(["Pending", "Ready", "Failed"]);

const TurnTag = Schema.Literals(["Idle", "Thinking", "Failed", "LimitReached"]);

const EntryTag = Schema.Literals(["Athlete", "Plan"]);

const History = Schema.Array(Schema.Struct({ plan: StatusTag, tag: EntryTag }));

const readyDraft = {
  phases: [
    {
      focus: "base",
      fromWeek: 1,
      name: "Base",
      toWeek: 4,
      weeklyMinutes: { high: 200, low: 150 },
    },
  ],
  rationale: "",
};

const statuses: Record<typeof StatusTag.Type, PlanRecord["status"]> = {
  Failed: PlanStatusSchema.cases.Failed.make({
    reason: PlanFailureReasonSchema.cases.CoachUnavailable.make({}),
  }),
  Pending: PlanStatusSchema.cases.Pending.make({}),
  Ready: PlanStatusSchema.cases.Ready.make(readyDraft),
};

const planWith = (tag: typeof StatusTag.Type, index: number): PlanRecord => ({
  athlete: Schema.decodeSync(AthleteIdSchema)("athlete"),
  blocks: [],
  createdAt: "2026-11-27T10:00:00.000Z",
  goal: {
    daysPerWeek: 4,
    notes: "",
    sports: ["run"],
    startsOn: "2026-11-30",
    title: `Plan ${index}`,
    weeks: 4,
  },
  id: Schema.decodeSync(PlanIdSchema)(
    `0f8fad5b-d9cb-469f-a165-${String(index).padStart(12, "0")}`
  ),
  role: "draft",
  status: statuses[tag],
});

const turns: Record<typeof TurnTag.Type, typeof Turn.Type> = {
  Failed: Turn.Failed({ reason: "timeout", retry: { transcript: [] } }),
  Idle: Turn.Idle(),
  LimitReached: Turn.LimitReached(),
  Thinking: Turn.Thinking({ input: { transcript: [] } }),
};

const expectedOutcome: Record<"Failed" | "Ready", "failed" | "ready"> = {
  Failed: "failed",
  Ready: "ready",
};

const base = initialModel({
  connectUrl: "/suunto/connect",
  signInNotice: Option.none(),
  suuntoNotice: Option.none(),
  today: "2026-11-27",
});

const modelOf = (
  turn: typeof TurnTag.Type,
  plans: readonly (typeof StatusTag.Type)[],
  history: typeof History.Type
): CoachModel => ({
  ...base,
  account: Account.SignedIn({ email: "runner@example.com" }),
  chat: {
    ...base.chat,
    entries: history.map((entry, index) =>
      entry.tag === "Athlete"
        ? ChatEntry.Athlete({ text: `Message ${index}` })
        : ChatEntry.Plan({ record: planWith(entry.plan, 1000 + index) })
    ),
    turn: turns[turn],
  },
  connection: Connection.Connected(),
  plans: plans.map(planWith),
});

const Plans = Schema.Array(StatusTag);

describe("coachMood", () => {
  it.prop(
    "thinks whenever a chat turn is in flight",
    { history: History, plans: Plans },
    ({ history, plans }) => {
      expect(coachMood(modelOf("Thinking", plans, history))).toBe("thinking");
    }
  );

  it.prop(
    "drafts while any plan is pending and no turn is in flight",
    {
      history: History,
      plans: Plans,
      turn: Schema.Literals(["Idle", "Failed", "LimitReached"]),
    },
    ({ history, plans, turn }) => {
      const withPending = [...plans, "Pending" as const];

      expect(coachMood(modelOf(turn, withPending, history))).toBe("drafting");
    }
  );

  it.prop(
    "reads the latest plan in the chat until the athlete speaks again",
    {
      before: History,
      latest: Schema.Literals(["Ready", "Failed"]),
      spokeAfter: Schema.Boolean,
    },
    ({ before, latest, spokeAfter }) => {
      const history = [
        ...before,
        { plan: latest, tag: "Plan" as const },
        ...(spokeAfter ? [{ plan: latest, tag: "Athlete" as const }] : []),
      ];

      const mood = coachMood(modelOf("Idle", ["Ready"], history));

      expect(mood).toBe(spokeAfter ? "idle" : expectedOutcome[latest]);
    }
  );

  it.prop(
    "fails when the last turn failed and nothing is drafting",
    { history: History, turn: Schema.Literals(["Failed", "LimitReached"]) },
    ({ history, turn }) => {
      expect(coachMood(modelOf(turn, ["Ready", "Failed"], history))).toBe(
        "failed"
      );
    }
  );
});
