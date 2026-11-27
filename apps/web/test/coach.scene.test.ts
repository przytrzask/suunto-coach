import { Dialog } from "@foldkit/ui";
import type { PlanRecord, TrainingGoal } from "@rat-stack/core/contracts";
import {
  AthleteIdSchema,
  PlanFailureReasonSchema,
  PlanIdSchema,
  PlanStatusSchema,
  PlanViolationSchema,
} from "@rat-stack/core/contracts";
import { Option, Schema } from "effect";
import {
  Command,
  Mount,
  all,
  click,
  expect,
  text,
  first,
  given,
  last,
  role,
  scene,
  selector,
  within,
} from "foldkit/scene";
import { describe, test } from "vitest";

import { SendTurn } from "../src/client/coach/chat/command.js";
import { Message as ChatMessage } from "../src/client/coach/chat/message.js";
import { ChatEntry, Turn } from "../src/client/coach/chat/model.js";
import type { CoachModel } from "../src/client/coach/model.js";
import {
  Account,
  Connection,
  Pane,
  initialModel,
} from "../src/client/coach/model.js";
import { update } from "../src/client/coach/update.js";
import { view } from "../src/features/coach/view.js";

const { Failed, Pending, Ready } = PlanStatusSchema.cases;

const connected: CoachModel = {
  ...initialModel({
    connectUrl: "/suunto/connect",
    signInNotice: Option.none(),
    suuntoNotice: Option.none(),
    today: "2026-11-09",
  }),
  account: Account.SignedIn({ email: "runner@example.com" }),
  connection: Connection.Connected(),
};

const goal: TrainingGoal = {
  daysPerWeek: 4,
  notes: "",
  sports: ["run"],
  startsOn: "2026-11-09",
  title: "Half marathon",
  weeks: 8,
};

const pendingId = Schema.decodeSync(PlanIdSchema)(
  "0f8fad5b-d9cb-469f-a165-70867728950e"
);

const pending: PlanRecord = {
  athlete: Schema.decodeSync(AthleteIdSchema)("athlete"),
  createdAt: "2026-11-05T10:00:00.000Z",
  goal,
  id: pendingId,
  status: Pending.make({}),
};

const ready: PlanRecord = {
  ...pending,
  status: Ready.make({
    draft: {
      phases: [
        {
          focus: "aerobic base",
          fromWeek: 1,
          name: "Base",
          toWeek: 8,
          weeklyMinutes: { high: 240, low: 180 },
        },
      ],
      rationale: "Start with easy volume.",
      weeks: [],
    },
  }),
};

describe("coach page", () => {
  test("explains why the coach needs Suunto before it can chat", () => {
    scene(
      { update, view },
      given({ ...connected, connection: Connection.Disconnected() }),
      expect(
        role("heading", { name: "Your coach starts from your real training" })
      ).toExist(),
      expect(role("link", { name: "Connect Suunto" })).toExist()
    );
  });

  test("tells the athlete why a Suunto sign-in did not connect", () => {
    scene(
      { update, view },
      given({
        ...connected,
        connection: Connection.Disconnected(),
        suuntoNotice: Option.some("expired"),
      }),
      expect(role("status")).toContainText("sign-in expired"),
      expect(role("link", { name: "Connect Suunto" })).toExist()
    );
  });

  test("asks before disconnecting Suunto and posts the disconnect", () => {
    scene(
      { update, view },
      given(connected),
      click(role("button", { name: "Disconnect" })),
      Command.resolve(Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()),
      Mount.resolve(
        Dialog.AcquireResources,
        Dialog.Message.SucceededAcquireResources()
      ),
      expect(role("heading", { name: "Disconnect Suunto?" })).toExist(),
      expect(within(role("dialog"), selector("form"))).toHaveAttr(
        "action",
        "/suunto/disconnect"
      )
    );
  });

  test("explains a plan the safety rules rejected", () => {
    scene(
      { update, view },
      given({
        ...connected,
        pane: Pane.Plan({ planId: pending.id }),
        plans: [
          {
            ...pending,
            status: Failed.make({
              reason: PlanFailureReasonSchema.cases.PlanRejected.make({
                violations: [
                  PlanViolationSchema.cases.RampTooSteep.make({
                    allowedMinutes: 150,
                    receivedMinutes: 210,
                    week: 3,
                  }),
                ],
              }),
            }),
          },
        ],
      }),
      expect(role("alert")).toContainText(
        "Week 3 jumps to 210 min (limit 150)."
      )
    );
  });

  test("opens a plan from the sidebar in place of the chat", () => {
    scene(
      { update, view },
      given({ ...connected, plans: [ready] }),
      expect(role("textbox", { name: "Message the coach" })).toExist(),
      click(role("button", { name: /Half marathon/u })),
      expect(text("Start with easy volume.")).toExist(),
      expect(role("textbox", { name: "Message the coach" })).not.toExist(),
      click(role("button", { name: "Coach chat" })),
      expect(role("textbox", { name: "Message the coach" })).toExist(),
      expect(text("Start with easy volume.")).not.toExist()
    );
  });

  test("lists plans newest first", () => {
    const older = {
      ...ready,
      createdAt: "2026-10-01T10:00:00.000Z",
      goal: { ...goal, title: "Autumn 10k" },
      id: Schema.decodeSync(PlanIdSchema)(
        "1f8fad5b-d9cb-469f-a165-70867728950e"
      ),
    };

    scene(
      { update, view },
      given({ ...connected, plans: [older, ready] }),
      expect(first(all.selector("nav li"))).toContainText("Half marathon"),
      expect(last(all.selector("nav li"))).toContainText("Autumn 10k")
    );
  });

  test("starts a fresh chat from the new chat button", () => {
    scene(
      { update, view },
      given({
        ...connected,
        chat: {
          ...connected.chat,
          entries: [ChatEntry.Athlete({ text: "Old goal" })],
        },
        pane: Pane.Plan({ planId: ready.id }),
        plans: [ready],
      }),
      click(role("button", { name: "New chat" })),
      Command.expectHas(SendTurn({ input: { transcript: [] } })),
      expect(text("Old goal")).not.toExist(),
      expect(role("textbox", { name: "Message the coach" })).toExist(),
      Command.resolve(
        SendTurn,
        ChatMessage.ReceivedReply({
          reply: { kind: "answer", text: "What are you training for?" },
        })
      )
    );
  });

  test("keeps the chat while the coach is still answering", () => {
    scene(
      { update, view },
      given({
        ...connected,
        chat: {
          ...connected.chat,
          turn: Turn.Thinking({ input: { transcript: [] } }),
        },
      }),
      expect(role("button", { name: "New chat" })).toBeDisabled()
    );
  });

  test("opens the plans drawer and closes it after a pick", () => {
    scene(
      { update, view },
      given({ ...connected, plans: [ready] }),
      expect(role("button", { name: "Open plans" })).toHaveAttr(
        "aria-expanded",
        "false"
      ),
      click(role("button", { name: "Open plans" })),
      expect(role("button", { name: "Open plans" })).toHaveAttr(
        "aria-expanded",
        "true"
      ),
      click(role("button", { name: /Half marathon/u })),
      expect(role("button", { name: "Open plans" })).toHaveAttr(
        "aria-expanded",
        "false"
      )
    );
  });

  test("shows the coach drafting while a plan is pending", () => {
    scene(
      { update, view },
      given({ ...connected, plans: [pending] }),
      expect(selector('aside coach-mascot[data-mood="drafting"]')).toExist(),
      expect(text("Drafting your plan…")).toExist()
    );
  });

  test("animates the coach in the chat while it is thinking", () => {
    scene(
      { update, view },
      given({
        ...connected,
        chat: {
          ...connected.chat,
          turn: Turn.Thinking({ input: { transcript: [] } }),
        },
      }),
      expect(selector('aside coach-mascot[data-mood="thinking"]')).toExist(),
      expect(selector('section coach-mascot[data-mood="thinking"]')).toExist(),
      expect(text("Thinking…")).toExist()
    );
  });
});
