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
  role,
  scene,
  selector,
  within,
} from "foldkit/scene";
import { describe, test } from "vitest";

import type { CoachModel } from "../src/client/coach/model.js";
import {
  Account,
  Connection,
  initialModel,
} from "../src/client/coach/model.js";
import { update } from "../src/client/coach/update.js";
import { view } from "../src/features/coach/view.js";

const { Failed, Pending } = PlanStatusSchema.cases;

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

const pending: PlanRecord = {
  athlete: Schema.decodeSync(AthleteIdSchema)("athlete"),
  createdAt: "2026-11-05T10:00:00.000Z",
  goal,
  id: Schema.decodeSync(PlanIdSchema)("0f8fad5b-d9cb-469f-a165-70867728950e"),
  status: Pending.make({}),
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
