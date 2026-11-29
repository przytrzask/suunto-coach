import { DatePicker } from "@foldkit/ui";
import type {
  CoachBlock,
  CoachReply,
  PlanRecord,
  TrainingGoal,
} from "@rat-stack/core/contracts";
import {
  PlanFailureReasonSchema,
  PlanStatusSchema,
} from "@rat-stack/core/contracts";
import { DateTime, Match, Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import { inertHtml as ih } from "foldkit/html";
import { defineView } from "foldkit/submodel";

import { Message as ChatMessage } from "../../client/coach/chat/message.js";
import type { ChatMessage as ChatMessageType } from "../../client/coach/chat/message.js";
import type { ChatModel } from "../../client/coach/chat/model.js";
import {
  COMPOSER_ID,
  ChatEntry,
  Turn,
  liveBlock,
} from "../../client/coach/chat/model.js";
import { calendarView, chevronDown } from "./calendar.js";
import { chatCopy, dayNames, failureText } from "./copy.js";
import { mascotView } from "./mascot.js";
import * as styles from "./styles.js";

const longDate = (isoDate: string) =>
  DateTime.formatUtc(DateTime.makeUnsafe(`${isoDate}T00:00:00Z`), {
    day: "numeric",
    locale: "en-GB",
    month: "short",
    weekday: "short",
    year: "numeric",
  });

const sportNames = (goal: TrainingGoal) =>
  goal.sports
    .map((sport) => `${sport.charAt(0).toUpperCase()}${sport.slice(1)}`)
    .join(" · ");

const hours = (minutes: number) =>
  (minutes / 60).toFixed(1).replace(/\.0$/u, "");

const goalCardView = (
  h: HtmlBuilder<ChatMessageType>,
  goal: TrainingGoal,
  live: boolean
): readonly Html[] => [
  h.div([h.Class(styles.blockLabel)], ["Your goal"]),
  h.dl(
    [h.Class(styles.summary)],
    [
      h.dt([], ["Goal"]),
      h.dd([], [goal.title]),
      h.dt([], ["Sports"]),
      h.dd([], [sportNames(goal)]),
      ...(goal.raceOn === undefined
        ? []
        : [h.dt([], ["Race day"]), h.dd([], [longDate(goal.raceOn)])]),
      h.dt([], ["First week"]),
      h.dd([], [longDate(goal.startsOn)]),
      h.dt([], ["Weeks"]),
      h.dd([], [String(goal.weeks)]),
      h.dt([], ["Days per week"]),
      h.dd([], [String(goal.daysPerWeek)]),
      ...(goal.notes.trim() === ""
        ? []
        : [h.dt([], ["Notes"]), h.dd([], [goal.notes])]),
    ]
  ),
  h.div(
    [h.Class(styles.row)],
    [
      h.button(
        [
          h.Type("button"),
          h.Class(styles.button.primary),
          h.Disabled(!live),
          h.OnClick(ChatMessage.ClickedCreatePlan({ goal })),
        ],
        ["Create plan"]
      ),
      h.button(
        [
          h.Type("button"),
          h.Class(styles.button.secondary),
          h.Disabled(!live),
          h.OnClick(ChatMessage.ClickedChange()),
        ],
        ["Change something"]
      ),
    ]
  ),
];

const datePickView = (
  h: HtmlBuilder<ChatMessageType>,
  chat: ChatModel,
  label: string
): readonly Html[] => [
  h.div([h.Class(styles.blockLabel)], [label]),
  h.submodel({
    model: chat.datePicker,
    slotId: chat.datePicker.id,
    toParentMessage: (message: DatePicker.Message) =>
      ChatMessage.GotDatePickerMessage({ message }),
    view: DatePicker.view,
    viewInputs: {
      anchor: { gap: 4, padding: 8, placement: "bottom-start" },
      ariaLabel: `${label}: pick a date`,
      backdropClassName: styles.popoverBackdrop,
      maybeSelectedDate: Option.none(),
      panelClassName: styles.popoverPanel,
      toCalendarView: calendarView,
      triggerClassName: styles.trigger,
      triggerContent: () =>
        ih.div(
          [ih.Class("flex w-full items-center justify-between gap-2")],
          [ih.span([], ["Pick a date"]), chevronDown()]
        ),
    },
  }),
];

const blockView = (
  h: HtmlBuilder<ChatMessageType>,
  chat: ChatModel,
  block: CoachBlock,
  live: boolean
): Html =>
  h.div(
    [h.Class(live ? styles.block : styles.blockInactive)],
    Match.value(block).pipe(
      Match.tagsExhaustive({
        Choices: ({ options }) => [
          h.div(
            [h.Class(styles.choices)],
            options.map((option) =>
              h.button(
                [
                  h.Type("button"),
                  h.Class(styles.smallButton.idle),
                  h.Disabled(!live),
                  h.OnClick(ChatMessage.PickedChoice({ option })),
                ],
                [option]
              )
            )
          ),
        ],
        DatePick: ({ label }) =>
          live
            ? datePickView(h, chat, label)
            : [h.div([h.Class(styles.blockLabel)], [label])],
        GoalCard: ({ goal }) => goalCardView(h, goal, live),
        NextBlockCard: ({ checkIn, planId }) => [
          h.div([h.Class(styles.blockLabel)], ["Your check-in"]),
          h.p([h.Class(styles.checkIn)], [checkIn.summary]),
          h.div(
            [h.Class(styles.row)],
            [
              h.button(
                [
                  h.Type("button"),
                  h.Class(styles.button.primary),
                  h.Disabled(!live),
                  h.OnClick(ChatMessage.ClickedPlanBlock({ checkIn, planId })),
                ],
                ["Plan next block"]
              ),
              h.button(
                [
                  h.Type("button"),
                  h.Class(styles.button.secondary),
                  h.Disabled(!live),
                  h.OnClick(ChatMessage.ClickedChange()),
                ],
                ["Change something"]
              ),
            ]
          ),
        ],
        NumberPick: ({ label, max, min, suggested }) => {
          const value = live ? chat.stepper : suggested;

          return [
            h.div([h.Class(styles.blockLabel)], [label]),
            h.div(
              [h.Class(styles.row)],
              [
                h.div(
                  [
                    h.Class(styles.stepper),
                    h.Role("group"),
                    h.AriaLabel(label),
                  ],
                  [
                    h.button(
                      [
                        h.Type("button"),
                        h.AriaLabel(`Fewer: ${label}`),
                        h.Disabled(!live || value <= min),
                        h.OnClick(ChatMessage.SteppedNumber({ delta: -1 })),
                      ],
                      ["−"]
                    ),
                    h.span([h.Class(styles.stepperValue)], [String(value)]),
                    h.button(
                      [
                        h.Type("button"),
                        h.AriaLabel(`More: ${label}`),
                        h.Disabled(!live || value >= max),
                        h.OnClick(ChatMessage.SteppedNumber({ delta: 1 })),
                      ],
                      ["+"]
                    ),
                  ]
                ),
                h.button(
                  [
                    h.Type("button"),
                    h.Class(styles.smallButton.idle),
                    h.Disabled(!live),
                    h.OnClick(ChatMessage.PickedNumber()),
                  ],
                  [`Use ${value}`]
                ),
              ]
            ),
          ];
        },
      })
    )
  );

const coachView = (
  h: HtmlBuilder<ChatMessageType>,
  chat: ChatModel,
  reply: CoachReply,
  live: boolean
) =>
  h.div(
    [h.Class(styles.chatEntry.coach)],
    [
      h.div([h.Class(styles.who)], ["Coach"]),
      h.div([h.Class(styles.bubble.coach)], [reply.text]),
      reply.block === undefined
        ? h.empty
        : blockView(h, chat, reply.block, live),
    ]
  );

const weekOneView = (h: HtmlBuilder<ChatMessageType>, record: PlanRecord) =>
  PlanStatusSchema.match(record.status, {
    Failed: () => [],
    Pending: () => [],
    Ready: () => {
      const first = record.blocks[0]?.weeks[0];

      return first === undefined
        ? []
        : [
            h.dt([], ["Week 1"]),
            h.dd(
              [],
              [
                first.sessions
                  .map(
                    (session) =>
                      `${dayNames[session.day - 1] ?? ""} ${session.sport} ${session.durationMinutes} min`
                  )
                  .join(" · "),
              ]
            ),
          ];
    },
  });

const retryablePlan = (record: PlanRecord) =>
  PlanStatusSchema.match(record.status, {
    Failed: ({ reason }) =>
      PlanFailureReasonSchema.match(reason, {
        CoachUnavailable: () => true,
        PlanRejected: () => false,
        SuuntoNotConnected: () => false,
        TrainingHistoryUnavailable: () => true,
      }),
    Pending: () => false,
    Ready: () => false,
  });

const planEntryView = (h: HtmlBuilder<ChatMessageType>, record: PlanRecord) =>
  h.div(
    [h.Class(styles.chatEntry.coach)],
    [
      h.div([h.Class(styles.who)], ["Coach"]),
      ...PlanStatusSchema.match(record.status, {
        Failed: ({ reason }) => [
          h.div(
            [h.Class(styles.bubble.coach), h.Role("alert")],
            failureText(reason).map((line) => h.p([], [line]))
          ),
          h.div(
            [h.Class(styles.row)],
            [
              retryablePlan(record)
                ? h.button(
                    [
                      h.Type("button"),
                      h.Class(styles.smallButton.idle),
                      h.OnClick(
                        ChatMessage.ClickedRetryPlan({ goal: record.goal })
                      ),
                    ],
                    ["Try again"]
                  )
                : h.button(
                    [
                      h.Type("button"),
                      h.Class(styles.smallButton.idle),
                      h.OnClick(ChatMessage.ClickedChange()),
                    ],
                    ["Change something"]
                  ),
            ]
          ),
        ],
        Pending: () => [
          h.p(
            [h.Class(styles.bubble.coach), h.AriaLive("polite")],
            [chatCopy.planDrafting]
          ),
        ],
        Ready: ({ phases }) => [
          h.div([h.Class(styles.bubble.coach)], [chatCopy.planReady]),
          h.div(
            [h.Class(styles.block)],
            [
              h.div(
                [h.Class(styles.blockLabel)],
                [`${record.goal.title} · ${record.goal.weeks} weeks`]
              ),
              h.dl(
                [h.Class(styles.summary)],
                [
                  ...phases.flatMap((phase) => [
                    h.dt([], [phase.name]),
                    h.dd(
                      [],
                      [
                        `Weeks ${phase.fromWeek}–${phase.toWeek} · ${phase.focus} · ${hours(phase.weeklyMinutes.low)}–${hours(phase.weeklyMinutes.high)} h`,
                      ]
                    ),
                  ]),
                  ...weekOneView(h, record),
                ]
              ),
              h.div(
                [h.Class(styles.row)],
                [
                  h.button(
                    [
                      h.Type("button"),
                      h.Class(styles.smallButton.idle),
                      h.OnClick(
                        ChatMessage.ClickedViewPlan({ planId: record.id })
                      ),
                    ],
                    ["View plan"]
                  ),
                ]
              ),
            ]
          ),
        ],
      }),
    ]
  );

const entryView = (
  h: HtmlBuilder<ChatMessageType>,
  chat: ChatModel,
  entry: typeof ChatEntry.Type,
  index: number
) =>
  ChatEntry.match(entry, {
    Athlete: ({ text }) =>
      h.div(
        [h.Class(styles.chatEntry.athlete)],
        [h.div([h.Class(styles.bubble.athlete)], [text])]
      ),
    Coach: ({ reply }) =>
      coachView(
        h,
        chat,
        reply,
        index === chat.entries.length - 1 && Option.isSome(liveBlock(chat))
      ),
    Notice: ({ text }) =>
      h.p([h.Class(styles.refusal), h.Role("alert")], [text]),
    Plan: ({ record }) => planEntryView(h, record),
  });

const turnView = (h: HtmlBuilder<ChatMessageType>, chat: ChatModel) =>
  Turn.match(chat.turn, {
    Failed: ({ reason }) =>
      h.div(
        [h.Class(styles.row), h.Role("alert")],
        [
          h.span([h.Class(styles.status)], [chatCopy.failed[reason]]),
          h.button(
            [
              h.Type("button"),
              h.Class(styles.smallButton.idle),
              h.OnClick(ChatMessage.ClickedRetry()),
            ],
            ["Try again"]
          ),
        ]
      ),
    Idle: () => h.empty,
    LimitReached: () =>
      h.div(
        [h.Class(styles.row), h.Role("alert")],
        [
          h.span([h.Class(styles.status)], [chatCopy.limit]),
          h.button(
            [
              h.Type("button"),
              h.Class(styles.smallButton.idle),
              h.OnClick(ChatMessage.ClickedNewChat()),
            ],
            ["New chat"]
          ),
        ]
      ),
    Thinking: () =>
      h.div(
        [h.Class(styles.thinkingRow)],
        [
          mascotView(h, "thinking", "small"),
          h.p(
            [h.Class(styles.status), h.Role("status"), h.AriaLive("polite")],
            [chatCopy.thinking]
          ),
        ]
      ),
  });

const arrowUp = () =>
  ih.svg(
    [
      ih.AriaHidden(true),
      ih.Class("size-4"),
      ih.Xmlns("http://www.w3.org/2000/svg"),
      ih.Fill("none"),
      ih.Stroke("currentColor"),
      ih.StrokeWidth("2.5"),
      ih.StrokeLinecap("round"),
      ih.StrokeLinejoin("round"),
      ih.ViewBox("0 0 24 24"),
    ],
    [ih.path([ih.D("M12 19V5M5 12l7-7 7 7")])]
  );

const composerView = (h: HtmlBuilder<ChatMessageType>, chat: ChatModel) =>
  h.form(
    [h.Class(styles.composer), h.OnSubmit(ChatMessage.SubmittedDraft())],
    [
      h.textarea([
        h.Id(COMPOSER_ID),
        h.Rows(1),
        h.Class(styles.composerInput),
        h.AriaLabel(chatCopy.composerLabel),
        h.Placeholder(chatCopy.composerPlaceholder),
        h.Value(chat.draft),
        h.Disabled(!Turn.guards.Idle(chat.turn)),
        h.OnInput((value) => ChatMessage.ChangedDraft({ value })),
        h.OnKeyDownPreventDefault((key, modifiers) =>
          key === "Enter" && !modifiers.shiftKey
            ? Option.some(ChatMessage.SubmittedDraft())
            : Option.none()
        ),
      ]),
      h.button(
        [
          h.Type("submit"),
          h.Class(styles.sendButton),
          h.AriaLabel(chatCopy.send),
          h.Disabled(!Turn.guards.Idle(chat.turn)),
        ],
        [arrowUp()]
      ),
    ]
  );

export const chatView = defineView<ChatModel, ChatMessageType>((chat, h) =>
  h.section(
    [h.Class(styles.chatPane), h.AriaLabel("Coach chat")],
    [
      h.div(
        [h.Class(styles.thread)],
        [
          h.div(
            [h.Class(styles.chat)],
            [
              ...chat.entries.map((entry, index) =>
                entryView(h, chat, entry, index)
              ),
              turnView(h, chat),
            ]
          ),
        ]
      ),
      h.div(
        [h.Class(styles.composerDock)],
        [composerView(h, chat), h.p([h.Class(styles.note)], [chatCopy.note])]
      ),
    ]
  )
);
