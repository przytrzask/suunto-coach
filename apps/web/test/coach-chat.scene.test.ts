import type {
  CoachReply,
  PlanRecord,
  TrainingGoal,
} from "@rat-stack/core/contracts";
import {
  AthleteIdSchema,
  BlockStatusSchema,
  ChoicesBlockSchema,
  GoalCardBlockSchema,
  NextBlockCardBlockSchema,
  PlanIdSchema,
  PlanStatusSchema,
  SessionIdSchema,
} from "@rat-stack/core/contracts";
import { Option, Schema } from "effect";
import {
  Command,
  click,
  expect,
  expectIgnored,
  given,
  keydown,
  role,
  scene,
  selector,
  submit,
  text,
  type,
} from "foldkit/scene";
import { describe, expect as vitestExpect, test } from "vitest";

import { SendTurn } from "../src/client/coach/chat/command.js";
import { Message as ChatMessage } from "../src/client/coach/chat/message.js";
import type { ChatModel } from "../src/client/coach/chat/model.js";
import { ChatEntry } from "../src/client/coach/chat/model.js";
import {
  PollPlan,
  RequestNextBlock,
  RequestPlan,
} from "../src/client/coach/command.js";
import { Message } from "../src/client/coach/message.js";
import type { CoachModel } from "../src/client/coach/model.js";
import {
  Account,
  Connection,
  initialModel,
} from "../src/client/coach/model.js";
import { update } from "../src/client/coach/update.js";
import { view } from "../src/features/coach/view.js";

const { Pending, Ready } = PlanStatusSchema.cases;

const fresh: CoachModel = {
  ...initialModel({
    connectUrl: "/suunto/connect",
    signInNotice: Option.none(),
    suuntoNotice: Option.none(),
    today: "2026-11-23",
  }),
  account: Account.SignedIn({ email: "runner@example.com" }),
};

const withEntries = (entries: ChatModel["entries"]): CoachModel => ({
  ...fresh,
  chat: { ...fresh.chat, entries },
  connection: Connection.Connected(),
});

const goal: TrainingGoal = {
  daysPerWeek: 5,
  notes: "Busy work weeks",
  sports: ["swim", "ride", "run"],
  startsOn: "2027-01-04",
  title: "Ironman Frankfurt, 5 Jul 2027",
  weeks: 26,
};

const distanceQuestion: CoachReply = {
  block: ChoicesBlockSchema.make({ options: ["70.3", "Full Ironman"] }),
  kind: "answer",
  text: "Great goal. Which distance?",
};

const goalCard: CoachReply = {
  block: GoalCardBlockSchema.make({ goal }),
  kind: "answer",
  text: "Here is the goal. Check it, then I'll draft the plan.",
};

const coach = (reply: CoachReply) => ChatEntry.Coach({ reply });

const gotTurn = (reply: CoachReply) => ChatMessage.ReceivedReply({ reply });

const failedTurn = (reason: "limit" | "timeout" | "unavailable") =>
  ChatMessage.FailedTurn({ reason });

const pending: PlanRecord = {
  athlete: Schema.decodeSync(AthleteIdSchema)("athlete"),
  blocks: [],
  createdAt: "2026-11-23T10:00:00.000Z",
  goal,
  id: Schema.decodeSync(PlanIdSchema)("0f8fad5b-d9cb-469f-a165-70867728950e"),
  role: "draft",
  status: Pending.make({}),
};

const ready: PlanRecord = {
  ...pending,
  blocks: [
    {
      block: 1,
      phase: "Base",
      status: BlockStatusSchema.cases.Ready.make({}),
      weeks: [
        {
          focus: "Easy volume",
          sessions: [
            {
              day: 2,
              description: "Technique",
              durationMinutes: 45,
              id: Schema.decodeSync(SessionIdSchema)(
                "7c9e6679-7425-40de-944b-e07fc1f90ae7"
              ),
              kind: "easy",
              sport: "swim",
              steps: [],
              title: "Technique swim",
            },
          ],
          week: 1,
        },
      ],
    },
  ],
  status: Ready.make({
    phases: [
      {
        focus: "aerobic volume",
        fromWeek: 1,
        name: "Base",
        toWeek: 26,
        weeklyMinutes: { high: 600, low: 480 },
      },
    ],
    rationale: "Build the engine first.",
  }),
};

describe("coach chat", () => {
  test("shows the connect screen and no chat until Suunto is connected", () => {
    scene(
      { update, view },
      given({ ...fresh, connection: Connection.Disconnected() }),
      expect(role("link", { name: "Connect Suunto" })).toExist(),
      expect(role("textbox", { name: "Message the coach" })).not.toExist()
    );
  });

  test("asks the coach to open the chat once Suunto reports connected", () => {
    const { commands, model } = update(
      fresh,
      Message.LoadedStatus({ connected: true })
    );

    vitestExpect(commands?.map((command) => command.name)).toStrictEqual([
      "SendTurn",
    ]);
    vitestExpect(Connection.guards.Connected(model.connection)).toBe(true);
  });

  test("sends a tapped choice as the athlete's reply", () => {
    scene(
      { update, view },
      given(withEntries([coach(distanceQuestion)])),
      click(role("button", { name: "Full Ironman" })),
      Command.expectHas(
        SendTurn({
          input: {
            message: "Full Ironman",
            transcript: [{ from: "coach", reply: distanceQuestion }],
          },
        })
      ),
      expect(text("The coach is thinking…")).toExist(),
      Command.resolve(SendTurn, gotTurn({ kind: "answer", text: "Noted." })),
      expect(text("Noted.")).toExist()
    );
  });

  test("keeps only the latest coach block live", () => {
    scene(
      { update, view },
      given(
        withEntries([
          coach(distanceQuestion),
          ChatEntry.Athlete({ text: "Full Ironman" }),
          coach({ kind: "answer", text: "Which race?" }),
        ])
      ),
      expect(role("button", { name: "70.3" })).toBeDisabled()
    );
  });

  test("creates the plan from the goal card and follows it in the chat", () => {
    scene(
      { update, view },
      given(withEntries([coach(goalCard)])),
      click(role("button", { name: "Create plan" })),
      Command.expectHas(RequestPlan({ goal })),
      Command.resolve(RequestPlan, Message.RequestedPlan({ record: pending })),
      expect(role("button", { name: "Create plan" })).toBeDisabled(),
      expect(text("Drafting your plan from your Suunto history…")).toExist(),
      Command.resolve(PollPlan, Message.PolledPlan({ record: ready })),
      expect(text("Your plan is ready.")).toExist(),
      expect(
        text("Drafting your plan from your Suunto history…")
      ).not.toExist(),
      expect(text("Weeks 1–26 · aerobic volume · 8–10 h")).toExist(),
      click(role("button", { name: "View plan" })),
      expect(text("Build the engine first.")).toExist(),
      expect(role("textbox", { name: "Message the coach" })).not.toExist()
    );
  });

  test("plans the next block from the check-in card and follows it on the plan page", () => {
    const checkIn = {
      summary: "Base felt easy. Missed one long ride for work.",
    };

    const active: PlanRecord = { ...ready, role: "active" };

    const planning: PlanRecord = {
      ...active,
      blocks: [
        ...active.blocks,
        {
          block: 2,
          checkIn,
          phase: "Base",
          status: BlockStatusSchema.cases.Pending.make({}),
          weeks: [],
        },
      ],
    };

    const detailed: PlanRecord = {
      ...planning,
      blocks: [
        ...active.blocks,
        {
          block: 2,
          checkIn,
          phase: "Base",
          status: BlockStatusSchema.cases.Ready.make({}),
          weeks: [{ focus: "Longer rides", sessions: [], week: 2 }],
        },
      ],
    };

    scene(
      { update, view },
      given({
        ...withEntries([
          coach({
            block: NextBlockCardBlockSchema.make({
              checkIn,
              planId: active.id,
            }),
            kind: "answer",
            text: "Here is what I will plan from.",
          }),
        ]),
        plans: [active],
      }),
      expect(text(checkIn.summary)).toExist(),
      click(role("button", { name: "Plan next block" })),
      Command.expectHas(RequestNextBlock({ checkIn, planId: active.id })),
      Command.resolve(
        RequestNextBlock,
        Message.RequestedBlock({ record: planning })
      ),
      expect(
        text(
          "Planning weeks 2–5 (Base) from your check-in and recent training…"
        )
      ).toExist(),
      Command.resolve(
        PollPlan({ planId: active.id }),
        Message.PolledPlan({ record: detailed })
      ),
      expect(text("Week 2: Longer rides")).toExist(),
      expect(text(/Planning weeks/u)).not.toExist()
    );
  });

  test("offers a new chat when the chat reaches its limit", () => {
    scene(
      { update, view },
      given(withEntries([coach(distanceQuestion)])),
      type(role("textbox", { name: "Message the coach" }), "Full distance"),
      submit(selector("form:not([action])")),
      expect(text("Full distance")).toExist(),
      Command.resolve(SendTurn, failedTurn("limit")),
      expect(role("alert")).toContainText("message limit"),
      click(role("button", { name: "New chat" })),
      Command.expectHas(SendTurn({ input: { transcript: [] } })),
      expect(text("Full distance")).not.toExist(),
      Command.resolve(SendTurn, gotTurn(distanceQuestion))
    );
  });

  test("says it ran out of time only when the turn timed out", () => {
    scene(
      { update, view },
      given(withEntries([coach(distanceQuestion)])),
      click(role("button", { name: "70.3" })),
      Command.resolve(SendTurn, failedTurn("timeout")),
      expect(role("alert")).toContainText("I didn't answer in time."),
      expect(role("button", { name: "Try again" })).toExist()
    );
  });

  test("retries a turn that failed with the same input", () => {
    const input = {
      message: "Frankfurt, 5 July 2027",
      transcript: [{ from: "coach" as const, reply: distanceQuestion }],
    };

    scene(
      { update, view },
      given(withEntries([coach(distanceQuestion)])),
      type(
        role("textbox", { name: "Message the coach" }),
        "Frankfurt, 5 July 2027"
      ),
      submit(selector("form:not([action])")),
      Command.resolve(SendTurn({ input }), failedTurn("unavailable")),
      expect(role("alert")).toContainText("I couldn't answer that."),
      click(role("button", { name: "Try again" })),
      Command.expectHas(SendTurn({ input })),
      Command.resolve(SendTurn, gotTurn({ kind: "answer", text: "Got it." }))
    );
  });

  test("sends on Enter and keeps Shift+Enter for a new line", () => {
    const composer = role("textbox", { name: "Message the coach" });
    const message = "Frankfurt\n5 July 2027";

    scene(
      { update, view },
      given(withEntries([coach(distanceQuestion)])),
      type(composer, message),
      keydown(composer, "Enter", { shiftKey: true }),
      expectIgnored(),
      Command.expectNone(),
      keydown(composer, "Enter"),
      Command.expectHas(
        SendTurn({
          input: {
            message,
            transcript: [{ from: "coach", reply: distanceQuestion }],
          },
        })
      ),
      Command.resolve(SendTurn, gotTurn({ kind: "answer", text: "Got it." }))
    );
  });
});
