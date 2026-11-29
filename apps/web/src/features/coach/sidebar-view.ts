import type { PlanRecord } from "@rat-stack/core/contracts";
import { PlanStatusSchema } from "@rat-stack/core/contracts";
import { Order, Array } from "effect";
import type { HtmlBuilder } from "foldkit/html";

import { Turn } from "../../client/coach/chat/model.js";
import { Message } from "../../client/coach/message.js";
import type { CoachMessage } from "../../client/coach/message.js";
import type { CoachModel } from "../../client/coach/model.js";
import { Connection, Pane } from "../../client/coach/model.js";
import { coachMood } from "../../client/coach/mood.js";
import { signedInRow } from "./account-view.js";
import { activationCopy, moodLabel, sidebarCopy } from "./copy.js";
import { mascotView } from "./mascot.js";
import * as styles from "./styles.js";

export const statusLabel = (plan: PlanRecord) =>
  PlanStatusSchema.match(plan.status, {
    Failed: () => "Failed",
    Pending: () => "Drafting",
    Ready: () => (plan.role === "active" ? activationCopy.active : "Ready"),
  });

const activeFirstThenNewest = Order.combine(
  Order.mapInput(
    Order.flip(Order.Boolean),
    (plan: PlanRecord) => plan.role === "active"
  ),
  Order.mapInput(Order.flip(Order.String), (plan: PlanRecord) => plan.createdAt)
);

const isPlanShown = (model: CoachModel, plan: PlanRecord) =>
  Pane.guards.Plan(model.pane) && model.pane.planId === plan.id;

const planItem = (
  model: CoachModel,
  plan: PlanRecord,
  h: HtmlBuilder<CoachMessage>
) =>
  h.keyed("li")(
    plan.id,
    [],
    [
      h.button(
        [
          h.Type("button"),
          h.Class(
            isPlanShown(model, plan)
              ? styles.planItem.selected
              : styles.planItem.idle
          ),
          ...(isPlanShown(model, plan) ? [h.AriaCurrent("page")] : []),
          h.OnClick(Message.ClickedPlan({ planId: plan.id })),
        ],
        [
          h.span([h.Class(styles.planItemTitle)], [plan.goal.title]),
          h.span(
            [h.Class(styles.planItemMeta)],
            [
              `${plan.goal.weeks} weeks from ${plan.goal.startsOn} · `,
              h.span([h.Class(styles.statusPill)], [statusLabel(plan)]),
            ]
          ),
        ]
      ),
    ]
  );

const chatItem = (model: CoachModel, h: HtmlBuilder<CoachMessage>) =>
  h.button(
    [
      h.Type("button"),
      h.Class(
        Pane.guards.Chat(model.pane)
          ? styles.planItem.selected
          : styles.planItem.idle
      ),
      ...(Pane.guards.Chat(model.pane) ? [h.AriaCurrent("page")] : []),
      h.OnClick(Message.ClickedChat()),
    ],
    [h.span([h.Class(styles.planItemTitle)], [sidebarCopy.chat])]
  );

const suuntoRow = (model: CoachModel, h: HtmlBuilder<CoachMessage>) =>
  Connection.guards.Connected(model.connection)
    ? h.div(
        [h.Class(styles.sidebarSuunto)],
        [
          h.span([], [sidebarCopy.suuntoConnected]),
          h.button(
            [
              h.Type("button"),
              h.Class(styles.linkButton),
              h.OnClick(Message.ClickedDisconnect()),
            ],
            ["Disconnect"]
          ),
        ]
      )
    : h.empty;

export const sidebarView = (
  model: CoachModel,
  email: string,
  h: HtmlBuilder<CoachMessage>
) =>
  h.aside(
    [
      h.Id("coach-sidebar"),
      h.AriaLabel(sidebarCopy.label),
      h.Class(model.drawerOpen ? styles.sidebarOpen : styles.sidebar),
    ],
    [
      h.div(
        [h.Class(styles.sidebarTop)],
        [
          h.button(
            [
              h.Type("button"),
              h.Class(styles.iconButton),
              h.AriaLabel(sidebarCopy.newChat),
              h.Title(sidebarCopy.newChat),
              h.Disabled(Turn.guards.Thinking(model.chat.turn)),
              h.OnClick(Message.ClickedNewChat()),
            ],
            ["＋"]
          ),
        ]
      ),
      h.div(
        [h.Class(styles.coachBlock)],
        [
          mascotView(h, coachMood(model), "large"),
          h.div([h.Class(styles.coachName)], [sidebarCopy.coach]),
          h.div(
            [h.Class(styles.coachMood), h.AriaLive("polite")],
            [moodLabel[coachMood(model)]]
          ),
        ]
      ),
      h.nav(
        [h.Class(styles.sidebarNav), h.AriaLabel(sidebarCopy.plans)],
        [
          chatItem(model, h),
          h.h2([h.Class(styles.sidebarHeading)], [sidebarCopy.plans]),
          model.plans.length === 0
            ? h.p([h.Class(styles.sidebarEmpty)], [sidebarCopy.noPlans])
            : h.ul(
                [h.Class(styles.planList)],
                Array.sort(model.plans, activeFirstThenNewest).map((plan) =>
                  planItem(model, plan, h)
                )
              ),
        ]
      ),
      h.div(
        [h.Class(styles.sidebarFooter)],
        [suuntoRow(model, h), signedInRow(email, h)]
      ),
    ]
  );
