import type { PlanRecord, PlanWeek } from "@rat-stack/core/contracts";
import { GoalEventSchema, PlanStatusSchema } from "@rat-stack/core/contracts";
import { Array, Option, Schema } from "effect";
import type { Document, Html, HtmlBuilder } from "foldkit/html";

import { Message } from "../../client/coach/message.js";
import type { CoachMessage } from "../../client/coach/message.js";
import type { CoachModel } from "../../client/coach/model.js";
import { Connection, Submission } from "../../client/coach/model.js";
import {
  dayNames,
  eventLabels,
  failureText,
  suuntoNoticeText,
} from "./copy.js";

const isGoalEvent = Schema.is(GoalEventSchema);

const field = (
  h: HtmlBuilder<CoachMessage>,
  id: string,
  label: string,
  control: Html
) => h.div([h.Class("field")], [h.label([h.For(id)], [label]), control]);

const connectionView = (model: CoachModel, h: HtmlBuilder<CoachMessage>) =>
  Connection.match(model.connection, {
    Checking: () =>
      h.p([h.Class("banner")], ["Checking your Suunto connection…"]),
    Connected: () => h.p([h.Class("banner ok")], ["Suunto connected."]),
    Disconnected: () =>
      h.p(
        [h.Class("banner warn")],
        [
          "Suunto is not connected yet. ",
          h.a([h.Href(model.connectUrl)], ["Connect Suunto"]),
        ]
      ),
    Unreachable: () =>
      h.p(
        [h.Class("banner warn")],
        ["The coach server is unreachable. Reload the page to retry."]
      ),
  });

const noticeView = (model: CoachModel, h: HtmlBuilder<CoachMessage>) =>
  Option.match(model.suuntoNotice, {
    onNone: () => h.empty,
    onSome: (notice) =>
      h.p(
        [
          h.Class(
            notice === "connected" || notice === "disconnected"
              ? "banner ok"
              : "banner warn"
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
    [h.Class("goal"), h.OnSubmit(Message.SubmittedGoal())],
    [
      field(
        h,
        "event",
        "Goal",
        h.select(
          [
            h.Id("event"),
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
          h.Value(model.form.notes),
          h.OnInput((value) => Message.ChangedNotes({ value })),
        ])
      ),
      h.button(
        [
          h.Type("submit"),
          h.Disabled(
            submitting(model) || !Connection.guards.Connected(model.connection)
          ),
        ],
        [submitting(model) ? "Sending…" : "Create plan"]
      ),
      Submission.match(model.submission, {
        Idle: () => h.empty,
        Refused: ({ message }) =>
          h.p([h.Class("refusal"), h.Role("alert")], [message]),
        Submitting: () => h.empty,
      }),
    ]
  );

const weekView = (h: HtmlBuilder<CoachMessage>, week: PlanWeek) =>
  h.section(
    [h.Class("week")],
    [
      h.h3([], [`Week ${week.week}: ${week.focus}`]),
      h.ul(
        [],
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
          h.p([h.Class("rationale")], [draft.rationale]),
          ...draft.weeks.map((week) => weekView(h, week)),
        ]
      ),
  });

const plansView = (model: CoachModel, h: HtmlBuilder<CoachMessage>) => {
  const selected = Array.findFirst(model.plans, (plan) =>
    Option.contains(model.selected, plan.id)
  );

  return h.section(
    [h.Class("plans")],
    [
      h.h2([], ["Your plans"]),
      model.plans.length === 0
        ? h.p([], ["No plans yet."])
        : h.ul(
            [h.Class("plan-list")],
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
                          ? "selected"
                          : ""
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
    [h.Class("coach")],
    [
      h.h1([], ["Suunto Coach"]),
      noticeView(model, h),
      connectionView(model, h),
      formView(model, h),
      plansView(model, h),
    ]
  ),
  title: "Suunto Coach",
});
