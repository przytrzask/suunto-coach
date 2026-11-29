import { DatePicker } from "@foldkit/ui";
import type {
  CoachBlock,
  CoachTurnInput,
  PlanRecord,
  Transcript,
} from "@rat-stack/core/contracts";
import {
  CHAT_TEXT_MAX,
  DatePickBlockSchema,
  GoalCardBlockSchema,
  NextBlockCardBlockSchema,
  NumberPickBlockSchema,
  PlanFailureReasonSchema,
  PlanStatusSchema,
  TRANSCRIPT_MAX_ENTRIES,
} from "@rat-stack/core/contracts";
import { Option, Schema } from "effect";
import { Update } from "foldkit";
import { CalendarDateFromIsoString } from "foldkit/calendar";

import type { CoachClient } from "../coach-client.js";
import { FocusComposer, SendTurn } from "./command.js";
import type { ChatMessage, ChatOutMessage } from "./message.js";
import { Message, OutMessage } from "./message.js";
import type { ChatModel } from "./model.js";
import { ChatEntry, Turn, datePickerFrom, init, liveBlock } from "./model.js";

type ChatReturn = Update.ReturnWithOutMessage<
  ChatModel,
  ChatMessage,
  ChatOutMessage,
  CoachClient
>;

export type ChatStepReturn = Update.Return<ChatModel, ChatMessage, CoachClient>;

const encodeCalendarDate = Schema.encodeSync(CalendarDateFromIsoString);

const failureSummary = (record: PlanRecord) =>
  PlanStatusSchema.match(record.status, {
    Failed: ({ reason }) =>
      PlanFailureReasonSchema.match(reason, {
        CoachUnavailable: () => "the coach did not answer while drafting",
        PlanRejected: ({ violations }) =>
          `the safety rules rejected every draft: ${JSON.stringify(violations)}`,
        SuuntoNotConnected: () => "Suunto is not connected",
        TrainingHistoryUnavailable: () => "Suunto history could not be read",
      }),
    Pending: () => "",
    Ready: () => "",
  });

export const planSummary = (record: PlanRecord): string =>
  PlanStatusSchema.match(record.status, {
    Failed: () =>
      `The plan for "${record.goal.title}" failed: ${failureSummary(record)}.`,
    Pending: () => `Drafting the plan for "${record.goal.title}".`,
    Ready: ({ phases }) =>
      `The plan for "${record.goal.title}" is ready with phases ${phases
        .map(
          (phase) => `${phase.name} (weeks ${phase.fromWeek}-${phase.toWeek})`
        )
        .join(", ")}.`,
  });

export const toTranscript = (
  entries: readonly (typeof ChatEntry.Type)[]
): Transcript =>
  entries
    .flatMap((entry): Transcript =>
      ChatEntry.match(entry, {
        Athlete: ({ text }): Transcript => [{ from: "athlete", text }],
        Coach: ({ reply }): Transcript => [{ from: "coach", reply }],
        Notice: (): Transcript => [],
        Plan: ({ record }): Transcript => [
          { from: "plan", summary: planSummary(record) },
        ],
      })
    )
    .slice(-TRANSCRIPT_MAX_ENTRIES);

const send = (model: ChatModel, input: CoachTurnInput): ChatStepReturn => ({
  commands: [SendTurn({ input })],
  model: { ...model, turn: Turn.Thinking({ input }) },
});

const say = (model: ChatModel, said: string): ChatStepReturn => {
  const text = said.trim().slice(0, CHAT_TEXT_MAX);

  if (text === "" || !Turn.guards.Idle(model.turn)) {
    return { model };
  }

  return send(
    {
      ...model,
      draft: "",
      entries: [...model.entries, ChatEntry.Athlete({ text })],
    },
    { message: text, transcript: toTranscript(model.entries) }
  );
};

export const open = (model: ChatModel): ChatStepReturn =>
  model.entries.length === 0 && Turn.guards.Idle(model.turn)
    ? send(model, { transcript: [] })
    : { model };

export const restart = (model: ChatModel): ChatStepReturn =>
  open(init(model.today));

export const planChanged = (
  model: ChatModel,
  record: PlanRecord,
  announce: boolean
): ChatStepReturn => {
  const known = model.entries.some(
    (entry) => ChatEntry.guards.Plan(entry) && entry.record.id === record.id
  );

  if (!known && !announce) {
    return { model };
  }

  return {
    model: {
      ...model,
      entries: known
        ? model.entries.map((entry) =>
            ChatEntry.guards.Plan(entry) && entry.record.id === record.id
              ? ChatEntry.Plan({ record })
              : entry
          )
        : [...model.entries, ChatEntry.Plan({ record })],
    },
  };
};

export const planRefused = (
  model: ChatModel,
  text: string
): ChatStepReturn => ({
  model: { ...model, entries: [...model.entries, ChatEntry.Notice({ text })] },
});

const isNumberPick = Schema.is(NumberPickBlockSchema);

const isDatePick = Schema.is(DatePickBlockSchema);

const isGoalCard = Schema.is(GoalCardBlockSchema);

const isNextBlockCard = Schema.is(NextBlockCardBlockSchema);

export const ask = (model: ChatModel, text: string): ChatStepReturn =>
  say(model, text);

const withReply = (model: ChatModel, block: CoachBlock | undefined) => {
  if (block !== undefined && isNumberPick(block)) {
    return { ...model, stepper: block.suggested };
  }

  if (block !== undefined && isDatePick(block)) {
    return {
      ...model,
      datePicker: datePickerFrom(model.today, block.min ?? model.today),
    };
  }

  return model;
};

const foldDatePicker = Update.foldChild({
  foldOutMessage: DatePicker.OutMessage.match<
    Update.Step<ChatModel, ChatMessage, CoachClient>
  >({
    ChangedViewMonth: () => (model) => ({ model }),
    ClearedDate: () => (model) => ({ model }),
    SelectedDate:
      ({ date }) =>
      (model) =>
        Option.match(Option.filter(liveBlock(model), isDatePick), {
          onNone: () => ({ model }),
          onSome: ({ label }) =>
            say(model, `${label}: ${encodeCalendarDate(date)}`),
        }),
  }),
  read: (model: ChatModel) => Option.some(model.datePicker),
  toParentMessage: (message: DatePicker.Message) =>
    Message.GotDatePickerMessage({ message }),
  update: DatePicker.update,
  write: (model: ChatModel, datePicker: DatePicker.Model) => ({
    ...model,
    datePicker,
  }),
});

export const update = (model: ChatModel, message: ChatMessage): ChatReturn =>
  Message.match<ChatReturn>(message, {
    ChangedDraft: ({ value }) => ({ model: { ...model, draft: value } }),
    ClickedChange: () => ({ commands: [FocusComposer()], model }),
    ClickedCreatePlan: ({ goal }) =>
      Option.isSome(Option.filter(liveBlock(model), isGoalCard))
        ? {
            model: {
              ...model,
              entries: [
                ...model.entries,
                ChatEntry.Athlete({ text: "Create plan" }),
              ],
            },
            outMessage: OutMessage.ConfirmedGoal({ goal }),
          }
        : { model },
    ClickedNewChat: () => restart(model),
    ClickedPlanBlock: ({ checkIn, planId }) =>
      Option.isSome(Option.filter(liveBlock(model), isNextBlockCard))
        ? {
            model: {
              ...model,
              entries: [
                ...model.entries,
                ChatEntry.Athlete({ text: "Plan next block" }),
              ],
            },
            outMessage: OutMessage.ConfirmedNextBlock({ checkIn, planId }),
          }
        : { model },
    ClickedRetry: () =>
      Turn.match(model.turn, {
        Failed: ({ retry }) => send(model, retry),
        Idle: () => ({ model }),
        LimitReached: () => ({ model }),
        Thinking: () => ({ model }),
      }),
    ClickedRetryPlan: ({ goal }) => ({
      model,
      outMessage: OutMessage.ConfirmedGoal({ goal }),
    }),
    ClickedViewPlan: ({ planId }) => ({
      model,
      outMessage: OutMessage.SelectedPlan({ planId }),
    }),
    FailedTurn: ({ reason }) =>
      Turn.match(model.turn, {
        Failed: () => ({ model }),
        Idle: () => ({ model }),
        LimitReached: () => ({ model }),
        Thinking: ({ input }) => ({
          model: {
            ...model,
            turn:
              reason === "limit"
                ? Turn.LimitReached()
                : Turn.Failed({ reason, retry: input }),
          },
        }),
      }),
    FocusedComposer: () => ({ model }),
    GotDatePickerMessage: ({ message: pickerMessage }) =>
      foldDatePicker(model, pickerMessage),
    PickedChoice: ({ option }) =>
      Option.isSome(liveBlock(model)) ? say(model, option) : { model },
    PickedNumber: () =>
      Option.match(Option.filter(liveBlock(model), isNumberPick), {
        onNone: () => ({ model }),
        onSome: ({ label }) => say(model, `${label}: ${model.stepper}`),
      }),
    ReceivedReply: ({ reply }) => ({
      model: withReply(
        {
          ...model,
          entries: [...model.entries, ChatEntry.Coach({ reply })],
          turn: Turn.Idle(),
        },
        reply.block
      ),
    }),
    SteppedNumber: ({ delta }) =>
      Option.match(Option.filter(liveBlock(model), isNumberPick), {
        onNone: () => ({ model }),
        onSome: ({ max, min }) => ({
          model: {
            ...model,
            stepper: Math.min(max, Math.max(min, model.stepper + delta)),
          },
        }),
      }),
    SubmittedDraft: () => say(model, model.draft),
  });
