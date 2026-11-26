import { Dialog } from "@foldkit/ui";
import type {
  PlanPhase,
  PlanRecord,
  PlanWeek,
} from "@rat-stack/core/contracts";
import { PlanStatusSchema } from "@rat-stack/core/contracts";
import { Array, Option } from "effect";
import type { Document, HtmlBuilder } from "foldkit/html";

import { Message } from "../../client/coach/message.js";
import type { CoachMessage } from "../../client/coach/message.js";
import type { CoachModel } from "../../client/coach/model.js";
import {
  Account,
  Connection,
  DISCONNECT_URL,
} from "../../client/coach/model.js";
import {
  signedInRow,
  signInNoticeView,
  signedOutView,
} from "./account-view.js";
import { chatView } from "./chat-view.js";
import { chatCopy, dayNames, failureText, suuntoNoticeText } from "./copy.js";
import * as styles from "./styles.js";

const connectionView = (model: CoachModel, h: HtmlBuilder<CoachMessage>) =>
  Connection.match(model.connection, {
    Checking: () =>
      h.p(
        [h.Class(styles.banner.neutral)],
        ["Checking your Suunto connection…"]
      ),
    Connected: () =>
      h.div(
        [h.Class(styles.bannerRow)],
        [
          h.span([], ["Suunto connected."]),
          h.button(
            [
              h.Type("button"),
              h.Class(styles.button.secondary),
              h.OnClick(Message.ClickedDisconnect()),
            ],
            ["Disconnect"]
          ),
        ]
      ),
    Disconnected: () =>
      h.section(
        [h.Class(styles.connectCard)],
        [
          h.h2([h.Class(styles.connectTitle)], [chatCopy.connectTitle]),
          h.p([h.Class(styles.connectText)], [chatCopy.connectText]),
          h.a(
            [h.Href(model.connectUrl), h.Class(styles.button.primary)],
            ["Connect Suunto"]
          ),
        ]
      ),
    Unreachable: () =>
      h.p(
        [h.Class(styles.banner.warn)],
        ["The coach server is unreachable. Reload the page to retry."]
      ),
  });

const disconnectDialogView = (
  model: CoachModel,
  h: HtmlBuilder<CoachMessage>
) =>
  h.submodel({
    model: model.disconnectDialog,
    slotId: model.disconnectDialog.id,
    toParentMessage: (message: Dialog.Message) =>
      Message.GotDisconnectDialogMessage({ message }),
    view: Dialog.view,
    viewInputs: {
      hasDescription: true,
      toView: ({
        backdrop,
        closeButton,
        description,
        dialog,
        isVisible,
        panel,
        title,
      }: Dialog.RenderInfo) =>
        h.dialog(
          [...dialog, h.Class(styles.dialog)],
          isVisible
            ? [
                h.div([...backdrop, h.Class(styles.backdrop)]),
                h.div(
                  [...panel, h.Class(styles.panel)],
                  [
                    h.h2(
                      [...title, h.Class(styles.dialogTitle)],
                      ["Disconnect Suunto?"]
                    ),
                    h.p(
                      [...description, h.Class(styles.dialogDescription)],
                      [
                        "The coach forgets your Suunto sign-in and asks Suunto to revoke it. You can connect again at any time.",
                      ]
                    ),
                    h.form(
                      [
                        h.Method("post"),
                        h.Action(DISCONNECT_URL),
                        h.Class(styles.dialogActions),
                      ],
                      [
                        h.button(
                          [
                            ...closeButton,
                            h.Type("button"),
                            h.Class(styles.button.secondary),
                          ],
                          ["Cancel"]
                        ),
                        h.button(
                          [h.Type("submit"), h.Class(styles.button.danger)],
                          ["Disconnect"]
                        ),
                      ]
                    ),
                  ]
                ),
              ]
            : []
        ),
    },
  });

const noticeView = (model: CoachModel, h: HtmlBuilder<CoachMessage>) =>
  Option.match(
    model.suuntoNotice.pipe(
      Option.filter(
        (notice) =>
          notice !== "connected" ||
          !Connection.guards.Connected(model.connection)
      )
    ),
    {
      onNone: () => h.empty,
      onSome: (notice) =>
        h.p(
          [
            h.Class(
              notice === "connected" || notice === "disconnected"
                ? styles.banner.ok
                : styles.banner.warn
            ),
            h.Role("status"),
          ],
          [suuntoNoticeText[notice]]
        ),
    }
  );

const statusLabel = (plan: PlanRecord) =>
  PlanStatusSchema.match(plan.status, {
    Failed: () => "Failed",
    Pending: () => "Drafting",
    Ready: () => "Ready",
  });

const weekView = (h: HtmlBuilder<CoachMessage>, week: PlanWeek) =>
  h.section(
    [h.Class(styles.week)],
    [
      h.h3([h.Class(styles.weekHeading)], [`Week ${week.week}: ${week.focus}`]),
      h.ul(
        [h.Class(styles.sessionList)],
        week.sessions.map((session) =>
          h.li(
            [],
            [
              h.strong(
                [],
                [
                  `${dayNames[session.day - 1] ?? ""} · ${session.kind} · ${session.durationMinutes} min`,
                ]
              ),
              ` ${session.description}`,
            ]
          )
        )
      ),
    ]
  );

const hours = (minutes: number) =>
  (minutes / 60).toFixed(1).replace(/\.0$/u, "");

const phasesView = (
  h: HtmlBuilder<CoachMessage>,
  phases: readonly PlanPhase[]
) =>
  h.section(
    [h.Class(styles.week)],
    [
      h.h3([h.Class(styles.weekHeading)], ["Phases"]),
      h.ul(
        [h.Class(styles.sessionList)],
        phases.map((phase) =>
          h.li(
            [],
            [
              h.strong(
                [],
                [
                  `${phase.name} · weeks ${phase.fromWeek}–${phase.toWeek} · ${hours(phase.weeklyMinutes.low)}–${hours(phase.weeklyMinutes.high)} h/week`,
                ]
              ),
              ` ${phase.focus}`,
            ]
          )
        )
      ),
    ]
  );

const planView = (record: PlanRecord, h: HtmlBuilder<CoachMessage>) =>
  PlanStatusSchema.match(record.status, {
    Failed: ({ reason }) =>
      h.div(
        [h.Role("alert")],
        failureText(reason).map((line) => h.p([], [line]))
      ),
    Pending: () =>
      h.p(
        [h.AriaLive("polite")],
        ["Drafting your plan from your Suunto history…"]
      ),
    Ready: ({ draft }) =>
      h.div(
        [],
        [
          h.p([h.Class(styles.rationale)], [draft.rationale]),
          phasesView(h, draft.phases),
          ...draft.weeks.map((week) => weekView(h, week)),
        ]
      ),
  });

const plansView = (model: CoachModel, h: HtmlBuilder<CoachMessage>) => {
  const selected = Array.findFirst(model.plans, (plan) =>
    Option.contains(model.selected, plan.id)
  );

  return h.section(
    [],
    [
      h.h2([h.Class(styles.subheading)], ["Your plans"]),
      model.plans.length === 0
        ? h.p([], ["No plans yet."])
        : h.ul(
            [h.Class(styles.planList)],
            model.plans.map((plan) =>
              h.keyed("li")(
                plan.id,
                [],
                [
                  h.button(
                    [
                      h.Type("button"),
                      h.Class(
                        Option.contains(model.selected, plan.id)
                          ? styles.planButton.selected
                          : styles.planButton.idle
                      ),
                      h.OnClick(Message.ClickedPlan({ planId: plan.id })),
                    ],
                    [
                      `${plan.goal.title} · ${plan.goal.weeks} weeks from ${plan.goal.startsOn} · ${statusLabel(plan)}`,
                    ]
                  ),
                ]
              )
            )
          ),
      Option.match(selected, {
        onNone: () => h.empty,
        onSome: (record) => planView(record, h),
      }),
    ]
  );
};

export const view = (
  model: CoachModel,
  h: HtmlBuilder<CoachMessage>
): Document => ({
  body: h.main(
    [h.Class(styles.page)],
    [
      h.h1([h.Class(styles.heading)], ["Suunto Coach"]),
      ...(Account.guards.SignedIn(model.account)
        ? [
            signedInRow(model.account.email, h),
            signInNoticeView(model, h),
            noticeView(model, h),
            connectionView(model, h),
            Connection.guards.Connected(model.connection)
              ? h.submodel({
                  model: model.chat,
                  slotId: "coach-chat",
                  toParentMessage: (message) =>
                    Message.GotChatMessage({ message }),
                  view: chatView,
                })
              : h.empty,
            plansView(model, h),
            disconnectDialogView(model, h),
          ]
        : [signInNoticeView(model, h), signedOutView(model, h)]),
    ]
  ),
  title: "Suunto Coach",
});
