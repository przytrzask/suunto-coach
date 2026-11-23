import type { Listbox, RadioGroup } from "@foldkit/ui";
import { DatePicker, Dialog } from "@foldkit/ui";
import type {
  PlanPhase,
  PlanRecord,
  PlanWeek,
} from "@rat-stack/core/contracts";
import { MAX_GOAL_WEEKS, PlanStatusSchema } from "@rat-stack/core/contracts";
import { Array, Option, Schema } from "effect";
import { CalendarDateFromIsoString } from "foldkit/calendar";
import type { Document, Html, HtmlBuilder } from "foldkit/html";
import { childAttributes, inertHtml as ih } from "foldkit/html";

import {
  DAY_COUNTS,
  DaysPicker,
  GoalPicker,
} from "../../client/coach/controls.js";
import { Message } from "../../client/coach/message.js";
import type { CoachMessage } from "../../client/coach/message.js";
import type { CoachModel } from "../../client/coach/model.js";
import {
  Connection,
  DISCONNECT_URL,
  GoalFormEventSchema,
  Submission,
  goalFormEvents,
} from "../../client/coach/model.js";
import { calendarView, chevronDown } from "./calendar.js";
import { dayNames, failureText, suuntoNoticeText } from "./copy.js";
import * as styles from "./styles.js";

const isGoalEvent = Schema.is(GoalFormEventSchema);

const decodeCalendarDate = Schema.decodeSync(CalendarDateFromIsoString);

const pickerField = (
  h: HtmlBuilder<CoachMessage>,
  labelId: string,
  label: string,
  control: Html
) =>
  h.div(
    [h.Class(styles.field), h.Role("group"), h.AriaLabelledBy(labelId)],
    [h.span([h.Id(labelId), h.Class(styles.label)], [label]), control]
  );

const goalPickerView = (model: CoachModel, h: HtmlBuilder<CoachMessage>) =>
  h.submodel({
    model: model.goalPicker,
    slotId: model.goalPicker.id,
    toParentMessage: (message: Listbox.Message) =>
      Message.GotGoalPickerMessage({ message }),
    view: GoalPicker.view,
    viewInputs: {
      anchor: { gap: 4, padding: 8, placement: "bottom-start" },
      backdropAttributes: childAttributes([h.Class(styles.popoverBackdrop)]),
      buttonAttributes: childAttributes([
        h.AriaLabelledBy("goal-label"),
        h.Class(styles.trigger),
      ]),
      buttonContent: h.div(
        [h.Class("flex w-full items-center justify-between gap-2")],
        [h.span([], [goalFormEvents[model.form.event].title]), chevronDown()]
      ),
      itemToConfig: (event, { isSelected }) => ({
        className: styles.listItem,
        content: h.div(
          [h.Class("flex items-center gap-2")],
          [
            h.span([h.Class(isSelected ? "w-4" : "invisible w-4")], ["✓"]),
            h.span(
              [],
              [isGoalEvent(event) ? goalFormEvents[event].title : event]
            ),
          ]
        ),
      }),
      items: GoalFormEventSchema.literals,
      itemsAttributes: childAttributes([h.Class(styles.listItems)]),
      maybeSelectedValue: Option.some(model.form.event),
    },
  });

const daysPickerView = (model: CoachModel, h: HtmlBuilder<CoachMessage>) =>
  h.submodel({
    model: model.daysPicker,
    slotId: model.daysPicker.id,
    toParentMessage: (message: RadioGroup.Message) =>
      Message.GotDaysPickerMessage({ message }),
    view: DaysPicker.view,
    viewInputs: {
      ariaLabel: "Training days per week",
      options: DAY_COUNTS,
      orientation: "Horizontal",
      selectedValue: Option.some(model.form.daysPerWeek),
      toView: ({ group, options }) =>
        h.div(
          [...group, h.Class("flex flex-wrap gap-2")],
          options.map((option) =>
            h.button(
              [
                ...option.option,
                h.Type("button"),
                h.Class(
                  option.isSelected ? styles.chip.selected : styles.chip.idle
                ),
              ],
              [option.value]
            )
          )
        ),
    },
  });

const startsOnPickerView = (model: CoachModel, h: HtmlBuilder<CoachMessage>) =>
  h.submodel({
    model: model.startsOnPicker,
    slotId: model.startsOnPicker.id,
    toParentMessage: (message: DatePicker.Message) =>
      Message.GotStartsOnPickerMessage({ message }),
    view: DatePicker.view,
    viewInputs: {
      anchor: { gap: 4, padding: 8, placement: "bottom-start" },
      ariaLabel: `First week starts: ${model.form.startsOn}`,
      backdropClassName: styles.popoverBackdrop,
      maybeSelectedDate: Option.some(decodeCalendarDate(model.form.startsOn)),
      panelClassName: styles.popoverPanel,
      toCalendarView: calendarView,
      triggerClassName: styles.trigger,
      triggerContent: () =>
        ih.div(
          [ih.Class("flex w-full items-center justify-between gap-2")],
          [ih.span([], [model.form.startsOn]), chevronDown()]
        ),
    },
  });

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
      pickerField(h, "goal-label", "Goal", goalPickerView(model, h)),
      pickerField(
        h,
        "starts-on-label",
        "First week starts",
        startsOnPickerView(model, h)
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
          h.Max(String(MAX_GOAL_WEEKS)),
          h.Value(model.form.weeks),
          h.OnInput((value) => Message.ChangedWeeks({ value })),
        ])
      ),
      pickerField(
        h,
        "days-label",
        "Training days per week",
        daysPickerView(model, h)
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
      noticeView(model, h),
      connectionView(model, h),
      formView(model, h),
      plansView(model, h),
      disconnectDialogView(model, h),
    ]
  ),
  title: "Suunto Coach",
});
