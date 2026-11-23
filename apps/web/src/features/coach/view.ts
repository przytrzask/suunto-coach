import { Dialog } from "@foldkit/ui";
import type { PlanRecord, PlanWeek } from "@rat-stack/core/contracts";
import { GoalEventSchema, PlanStatusSchema } from "@rat-stack/core/contracts";
import { Array, Option, Schema } from "effect";
import type { Document, Html, HtmlBuilder } from "foldkit/html";

import { Message } from "../../client/coach/message.js";
import type { CoachMessage } from "../../client/coach/message.js";
import type { CoachModel } from "../../client/coach/model.js";
import {
  Connection,
  DISCONNECT_URL,
  Submission,
} from "../../client/coach/model.js";
import {
  dayNames,
  eventLabels,
  failureText,
  suuntoNoticeText,
} from "./copy.js";
import * as styles from "./styles.js";

const isGoalEvent = Schema.is(GoalEventSchema);

const field = (
  h: HtmlBuilder<CoachMessage>,
  id: string,
  label: string,
  control: Html
) =>
  h.div(
    [h.Class(styles.field)],
    [h.label([h.For(id), h.Class(styles.label)], [label]), control]
  );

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
      h.p(
        [h.Class(styles.banner.warn)],
        [
          "Suunto is not connected yet. ",
          h.a(
            [h.Href(model.connectUrl), h.Class(styles.link)],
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
  Option.match(model.suuntoNotice, {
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
  });

const submitting = (model: CoachModel) =>
  Submission.guards.Submitting(model.submission);

const statusLabel = (plan: PlanRecord) =>
  PlanStatusSchema.match(plan.status, {
    Failed: () => "Failed",
    Pending: () => "Drafting",
    Ready: () => "Ready",
  });

const formView = (model: CoachModel, h: HtmlBuilder<CoachMessage>) =>
  h.form(
    [h.Class(styles.form), h.OnSubmit(Message.SubmittedGoal())],
    [
      field(
        h,
        "event",
        "Goal",
        h.select(
          [
            h.Id("event"),
            h.Class(styles.control),
            h.Value(model.form.event),
            h.OnChange((value) =>
              isGoalEvent(value)
                ? Message.ChangedEvent({ value })
                : Message.ChangedEvent({ value: model.form.event })
            ),
          ],
          GoalEventSchema.literals.map((event) =>
            h.option(
              [h.Value(event), h.Selected(event === model.form.event)],
              [eventLabels[event]]
            )
          )
        )
      ),
      field(
        h,
        "startsOn",
        "First week starts",
        h.input([
          h.Id("startsOn"),
          h.Class(styles.control),
          h.Type("date"),
          h.Value(model.form.startsOn),
          h.OnInput((value) => Message.ChangedStartsOn({ value })),
        ])
      ),
      field(
        h,
        "weeks",
        "Weeks",
        h.input([
          h.Id("weeks"),
          h.Class(styles.control),
          h.Type("number"),
          h.Min("1"),
          h.Max("24"),
          h.Value(model.form.weeks),
          h.OnInput((value) => Message.ChangedWeeks({ value })),
        ])
      ),
      field(
        h,
        "daysPerWeek",
        "Training days per week",
        h.input([
          h.Id("daysPerWeek"),
          h.Class(styles.control),
          h.Type("number"),
          h.Min("2"),
          h.Max("7"),
          h.Value(model.form.daysPerWeek),
          h.OnInput((value) => Message.ChangedDaysPerWeek({ value })),
        ])
      ),
      field(
        h,
        "notes",
        "Anything the coach should know",
        h.textarea([
          h.Id("notes"),
          h.Class(styles.control),
          h.Value(model.form.notes),
          h.OnInput((value) => Message.ChangedNotes({ value })),
        ])
      ),
      h.button(
        [
          h.Type("submit"),
          h.Class(styles.button.primary),
          h.Disabled(
            submitting(model) || !Connection.guards.Connected(model.connection)
          ),
        ],
        [submitting(model) ? "Sending…" : "Create plan"]
      ),
      Submission.match(model.submission, {
        Idle: () => h.empty,
        Refused: ({ message }) =>
          h.p([h.Class(styles.refusal), h.Role("alert")], [message]),
        Submitting: () => h.empty,
      }),
    ]
  );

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
                      `${eventLabels[plan.goal.event]} · ${plan.goal.weeks} weeks from ${plan.goal.startsOn} · ${statusLabel(plan)}`,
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
      noticeView(model, h),
      connectionView(model, h),
      formView(model, h),
      plansView(model, h),
      disconnectDialogView(model, h),
    ]
  ),
  title: "Suunto Coach",
});
