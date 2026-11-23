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
  click,
  expect,
  given,
  label,
  role,
  scene,
  selector,
  submit,
  text,
  type,
  within,
} from "foldkit/scene";
import { describe, test } from "vitest";

import { PollPlan, RequestPlan } from "../src/client/coach/command.js";
import { Message } from "../src/client/coach/message.js";
import type { CoachModel } from "../src/client/coach/model.js";
import { Connection, initialModel } from "../src/client/coach/model.js";
import { update } from "../src/client/coach/update.js";
import { view } from "../src/features/coach/view.js";

const { Failed, Pending, Ready } = PlanStatusSchema.cases;

const connected: CoachModel = {
  ...initialModel({
    connectUrl: "/suunto/connect",
    suuntoNotice: Option.none(),
    today: "2026-11-09",
  }),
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

const pending: PlanRecord = {
  athlete: Schema.decodeSync(AthleteIdSchema)("athlete"),
  createdAt: "2026-11-05T10:00:00.000Z",
  goal,
  id: Schema.decodeSync(PlanIdSchema)("0f8fad5b-d9cb-469f-a165-70867728950e"),
  status: Pending.make({}),
};

const ready: PlanRecord = {
  ...pending,
  status: Ready.make({
    draft: {
      phases: [
        {
          focus: "Easy aerobic running",
          fromWeek: 1,
          name: "Base",
          toWeek: 8,
          weeklyMinutes: { high: 240, low: 180 },
        },
      ],
      rationale: "Build volume gently.",
      weeks: [
        {
          focus: "Aerobic base",
          sessions: [
            {
              day: 7,
              description: "Relaxed long run",
              durationMinutes: 70,
              kind: "long",
              sport: "run",
            },
          ],
          week: 1,
        },
      ],
    },
  }),
};

describe("coach page", () => {
  test("asks to connect Suunto before a plan can be requested", () => {
    scene(
      { update, view },
      given({ ...connected, connection: Connection.Disconnected() }),
      expect(role("link", { name: "Connect Suunto" })).toExist(),
      expect(role("button", { name: "Create plan" })).toBeDisabled()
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

  test("requests a plan from the form and polls until it is ready", () => {
    scene(
      { update, view },
      given(connected),
      submit(role("form")),
      Command.expectHas(RequestPlan({ goal })),
      Command.resolve(RequestPlan, Message.RequestedPlan({ record: pending })),
      expect(text("Drafting your plan from your Suunto history…")).toExist(),
      Command.resolve(PollPlan, Message.PolledPlan({ record: ready })),
      expect(role("heading", { name: "Week 1: Aerobic base" })).toExist(),
      expect(text("Build volume gently.")).toExist(),
      expect(role("button", { name: /^Half marathon · 8 weeks/u })).toExist(),
      expect(text("Base · weeks 1–8 · 3–4 h/week")).toExist(),
      Command.expectNone()
    );
  });

  test("refuses an out-of-range goal without calling the server", () => {
    scene(
      { update, view },
      given(connected),
      type(label("Weeks"), "60"),
      submit(role("form")),
      expect(role("alert")).toContainText("1 to 52 weeks"),
      Command.expectNone()
    );
  });

  test("explains a plan the safety rules rejected", () => {
    scene(
      { update, view },
      given({
        ...connected,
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
        selected: Option.some(pending.id),
      }),
      expect(role("alert")).toContainText(
        "Week 3 jumps to 210 min (limit 150)."
      )
    );
  });
});
