import { Dialog } from "@foldkit/ui";
import type {
  PlanPhase,
  PlanRecord,
  PlanWeek,
  PlannedSession,
  SessionState,
} from "@rat-stack/core/contracts";
import {
  BlockStatusSchema,
  PlanStatusSchema,
  blockInProgress,
  nextBlock,
  planDownloadPath,
  sessionDate,
  sessionFilePath,
} from "@rat-stack/core/contracts";
import { Array, Option } from "effect";
import type { Document, HtmlBuilder } from "foldkit/html";

import { Message } from "../../client/coach/message.js";
import type { CoachMessage } from "../../client/coach/message.js";
import type { CoachModel } from "../../client/coach/model.js";
import {
  Account,
  Activation,
  Connection,
  DISCONNECT_URL,
  Pane,
} from "../../client/coach/model.js";
import { signInNoticeView, signedOutView } from "./account-view.js";
import { chatView } from "./chat-view.js";
import {
  activationCopy,
  blockCopy,
  chatCopy,
  dayNames,
  downloadCopy,
  failureText,
  progressCopy,
  sidebarCopy,
  suuntoNoticeText,
} from "./copy.js";
import { profileBars, zoneHeight } from "./profile.js";
import {
  clockHours,
  mainTargetText,
  shortDate,
  weekMinutesOf,
} from "./session-text.js";
import { sidebarView, statusLabel } from "./sidebar-view.js";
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

const profileView = (h: HtmlBuilder<CoachMessage>, session: PlannedSession) => {
  const bars = profileBars(session.sport, session.steps);

  return h.div(
    [
      h.Class(styles.profile),
      h.Role("img"),
      h.AriaLabel(`Intensity profile of ${session.title}`),
    ],
    bars.map((bar) =>
      h.i([
        h.Class(`${styles.profileBar} ${styles.zone[bar.zone]}`),
        h.Style({
          flex: String(bar.weight),
          height: zoneHeight(bar.zone),
        }),
      ])
    )
  );
};

type SessionStates = ReadonlyMap<string, SessionState>;

const progressPill = (h: HtmlBuilder<CoachMessage>, state: SessionState) =>
  state === "upcoming"
    ? h.empty
    : h.span(
        [
          h.Class(
            state === "done" ? styles.progress.done : styles.progress.missed
          ),
        ],
        [progressCopy[state]]
      );

const sessionCard = (
  h: HtmlBuilder<CoachMessage>,
  planId: string,
  session: PlannedSession,
  date: string,
  states: SessionStates
) =>
  h.li(
    [h.Class(styles.sessionCard)],
    [
      h.div(
        [h.Class(styles.sessionHead)],
        [
          h.span(
            [h.Class(styles.sessionDay)],
            [`${dayNames[session.day - 1] ?? ""} ${shortDate(date)}`]
          ),
          h.span(
            [h.Class(styles.sessionPills)],
            [
              progressPill(h, states.get(session.id) ?? "upcoming"),
              h.span([h.Class(styles.sportPill)], [session.sport]),
            ]
          ),
        ]
      ),
      h.h4([h.Class(styles.sessionTitle)], [session.title]),
      h.p(
        [h.Class(styles.sessionTarget)],
        [
          h.span(
            [h.Class(styles.sessionTargetText)],
            [mainTargetText(session)]
          ),
          h.span(
            [h.Class(styles.sessionDuration)],
            [`${session.durationMinutes} min`]
          ),
        ]
      ),
      profileView(h, session),
      h.div(
        [h.Class(styles.sessionFoot)],
        [
          h.p([h.Class(styles.sessionDescription)], [session.description]),
          h.a(
            [
              h.Class(styles.fileLink),
              h.Href(sessionFilePath(planId, session.id)),
              h.Download(""),
              h.AriaLabel(downloadCopy.sessionLabel(session.title, date)),
            ],
            [downloadCopy.session]
          ),
        ]
      ),
    ]
  );

const weekView = (
  h: HtmlBuilder<CoachMessage>,
  planId: string,
  week: PlanWeek,
  startsOn: string,
  states: SessionStates
) =>
  h.section(
    [h.Class(styles.week)],
    [
      h.header(
        [h.Class(styles.weekHeader)],
        [
          h.h3(
            [h.Class(styles.weekHeading)],
            [`Week ${week.week}: ${week.focus}`]
          ),
          h.span([h.Class(styles.weekMeta)], [clockHours(weekMinutesOf(week))]),
        ]
      ),
      h.ul(
        [h.Class(styles.sessionGrid)],
        week.sessions.map((session) =>
          sessionCard(
            h,
            planId,
            session,
            sessionDate(startsOn, week.week, session.day),
            states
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
    [h.Class(styles.phases)],
    [
      h.h3([h.Class(styles.phasesHeading)], ["Phases"]),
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

const downloadView = (h: HtmlBuilder<CoachMessage>, record: PlanRecord) =>
  record.blocks.some((block) => block.weeks.length > 0)
    ? h.div(
        [h.Class(styles.planActions)],
        [
          h.a(
            [
              h.Class(
                record.role === "active"
                  ? styles.button.primary
                  : styles.button.secondary
              ),
              h.Href(planDownloadPath(record.id)),
              h.Download(""),
            ],
            [downloadCopy.plan]
          ),
          h.span([h.Class(styles.planActionsNote)], [downloadCopy.planNote]),
        ]
      )
    : h.empty;

const upcomingBlock = (record: PlanRecord) =>
  PlanStatusSchema.guards.Ready(record.status) && record.blocks.length > 0
    ? Option.fromNullishOr(
        nextBlock({ ...record, phases: record.status.phases })
      )
    : Option.none();

const canPlanNextBlock = (record: PlanRecord) =>
  Option.isSome(upcomingBlock(record)) && !blockInProgress(record.blocks);

const blockStateView = (record: PlanRecord, h: HtmlBuilder<CoachMessage>) =>
  Option.match(
    Option.all([
      upcomingBlock(record),
      Option.fromNullishOr(record.blocks.at(-1)),
    ]),
    {
      onNone: () => h.empty,
      onSome: ([range, last]) =>
        last.block === range.block
          ? BlockStatusSchema.match(last.status, {
              Failed: ({ reason }) =>
                h.div(
                  [h.Role("alert"), h.Class(styles.blockNotice)],
                  [
                    h.p([], [blockCopy.failed(range.fromWeek, range.toWeek)]),
                    ...failureText(reason).map((line) => h.p([], [line])),
                  ]
                ),
              Pending: () =>
                h.p(
                  [h.AriaLive("polite"), h.Class(styles.blockNotice)],
                  [
                    blockCopy.planning(
                      range.fromWeek,
                      range.toWeek,
                      range.phase
                    ),
                  ]
                ),
              Ready: () => h.empty,
            })
          : h.empty,
    }
  );

const activationRefusal = (model: CoachModel, record: PlanRecord) =>
  Activation.guards.Refused(model.activation) &&
  model.activation.planId === record.id
    ? Option.some(model.activation.message)
    : Option.none();

const activationView = (
  model: CoachModel,
  record: PlanRecord,
  h: HtmlBuilder<CoachMessage>
) => {
  if (!PlanStatusSchema.guards.Ready(record.status)) {
    return h.empty;
  }

  if (record.role === "active") {
    return h.div(
      [h.Class(styles.planActions)],
      [
        canPlanNextBlock(record)
          ? h.button(
              [
                h.Type("button"),
                h.Class(styles.button.secondary),
                h.OnClick(Message.ClickedPlanNextBlock({ planId: record.id })),
              ],
              [blockCopy.planNext]
            )
          : h.empty,
        h.span([h.Class(styles.planActionsNote)], [activationCopy.activeNote]),
      ]
    );
  }

  const starting =
    Activation.guards.Starting(model.activation) &&
    model.activation.planId === record.id;

  return h.div(
    [h.Class(styles.planActions)],
    [
      h.button(
        [
          h.Type("button"),
          h.Class(styles.button.primary),
          h.Disabled(starting),
          h.OnClick(Message.ClickedStartPlan({ planId: record.id })),
        ],
        [starting ? activationCopy.starting : activationCopy.start]
      ),
      h.span([h.Class(styles.planActionsNote)], [activationCopy.startNote]),
      Option.match(activationRefusal(model, record), {
        onNone: () => h.empty,
        onSome: (refusal) =>
          h.p([h.Role("alert"), h.Class(styles.refusal)], [refusal]),
      }),
    ]
  );
};

const planView = (
  record: PlanRecord,
  states: SessionStates,
  h: HtmlBuilder<CoachMessage>
) =>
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
    Ready: ({ phases, rationale }) =>
      h.div(
        [],
        [
          downloadView(h, record),
          h.p([h.Class(styles.rationale)], [rationale]),
          phasesView(h, phases),
          ...record.blocks
            .flatMap((block) => block.weeks)
            .map((week) =>
              weekView(h, record.id, week, record.goal.startsOn, states)
            ),
          blockStateView(record, h),
        ]
      ),
  });

const shownPlan = (model: CoachModel) =>
  Pane.guards.Plan(model.pane)
    ? Array.findFirst(model.plans, (plan) =>
        Pane.guards.Plan(model.pane) ? plan.id === model.pane.planId : false
      )
    : Option.none();

const progressOf = (model: CoachModel, record: PlanRecord) =>
  model.progress.pipe(
    Option.filter(
      (loaded) => loaded.planId === record.id && record.role === "active"
    ),
    Option.map((loaded) => loaded.progress)
  );

const sessionStates = (model: CoachModel, record: PlanRecord): SessionStates =>
  new Map(
    Option.match(progressOf(model, record), {
      onNone: () => [],
      onSome: ({ sessions }) =>
        sessions.map((entry) => [entry.sessionId, entry.state] as const),
    })
  );

const planMeta = (model: CoachModel, record: PlanRecord) =>
  [
    `${record.goal.weeks} weeks from ${record.goal.startsOn}`,
    statusLabel(record),
    ...Option.match(
      Option.filter(progressOf(model, record), ({ due }) => due > 0),
      {
        onNone: () => [],
        onSome: ({ done, due }) => [progressCopy.summary(done, due)],
      }
    ),
  ].join(" · ");

const planPaneView = (
  model: CoachModel,
  record: PlanRecord,
  h: HtmlBuilder<CoachMessage>
) =>
  h.article(
    [h.Class(styles.planPane)],
    [
      h.h1([h.Class(styles.planTitle)], [record.goal.title]),
      h.p([h.Class(styles.planMeta)], [planMeta(model, record)]),
      activationView(model, record, h),
      planView(record, sessionStates(model, record), h),
    ]
  );

const chatPaneView = (model: CoachModel, h: HtmlBuilder<CoachMessage>) =>
  Connection.guards.Connected(model.connection)
    ? h.submodel({
        model: model.chat,
        slotId: "coach-chat",
        toParentMessage: (message) => Message.GotChatMessage({ message }),
        view: chatView,
      })
    : h.div([h.Class(styles.thread)], [connectionView(model, h)]);

const mainPaneView = (model: CoachModel, h: HtmlBuilder<CoachMessage>) =>
  Option.match(shownPlan(model), {
    onNone: () => chatPaneView(model, h),
    onSome: (record) =>
      h.div([h.Class(styles.thread)], [planPaneView(model, record, h)]),
  });

const topbarView = (model: CoachModel, h: HtmlBuilder<CoachMessage>) =>
  h.div(
    [h.Class(styles.topbar)],
    [
      h.button(
        [
          h.Type("button"),
          h.Class(styles.menuButton),
          h.AriaLabel(sidebarCopy.openPlans),
          h.AriaExpanded(model.drawerOpen),
          h.AriaControls("coach-sidebar"),
          h.OnClick(Message.ToggledDrawer()),
        ],
        ["☰"]
      ),
      h.span(
        [h.Class(styles.topbarTitle)],
        [
          Option.match(shownPlan(model), {
            onNone: () => sidebarCopy.chat,
            onSome: (record) => record.goal.title,
          }),
        ]
      ),
    ]
  );

const shellView = (
  model: CoachModel,
  email: string,
  h: HtmlBuilder<CoachMessage>
) =>
  h.div(
    [
      h.Class(styles.shell),
      h.OnKeyDownPreventDefault((key) =>
        key === "Escape" && model.drawerOpen
          ? Option.some(Message.ClosedDrawer())
          : Option.none()
      ),
    ],
    [
      sidebarView(model, email, h),
      model.drawerOpen
        ? h.div([
            h.Class(styles.drawerBackdrop),
            h.OnClick(Message.ClosedDrawer()),
          ])
        : h.empty,
      h.main(
        [h.Class(styles.mainPane)],
        [
          topbarView(model, h),
          h.div(
            [h.Class(styles.notices)],
            [signInNoticeView(model, h), noticeView(model, h)]
          ),
          mainPaneView(model, h),
        ]
      ),
      disconnectDialogView(model, h),
    ]
  );

export const view = (
  model: CoachModel,
  h: HtmlBuilder<CoachMessage>
): Document => ({
  body: Account.guards.SignedIn(model.account)
    ? shellView(model, model.account.email, h)
    : h.main(
        [h.Class(styles.page)],
        [
          h.h1([h.Class(styles.heading)], ["Suunto Coach"]),
          signInNoticeView(model, h),
          signedOutView(model, h),
        ]
      ),
  title: "Suunto Coach",
});
