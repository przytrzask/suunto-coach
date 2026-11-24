import { DatePicker } from "@foldkit/ui";
import type { CoachBlock } from "@rat-stack/core/contracts";
import {
  CoachReplySchema,
  CoachTurnInputSchema,
  IsoDateSchema,
  PlanRecordSchema,
} from "@rat-stack/core/contracts";
import { Option, Schema } from "effect";
import { CalendarDateFromIsoString } from "foldkit/calendar";
import { defineTaggedUnion } from "foldkit/schema";

export const CHAT_DATE_PICKER_ID = "chat-date";

export const COMPOSER_ID = "chat-composer";

export const ChatEntry = defineTaggedUnion({
  Athlete: { text: Schema.String },
  Coach: { reply: CoachReplySchema },
  Notice: { text: Schema.String },
  Plan: { record: PlanRecordSchema },
});

export const Turn = defineTaggedUnion({
  Failed: {
    reason: Schema.Literals(["notConnected", "timeout", "unavailable"]),
    retry: CoachTurnInputSchema,
  },
  Idle: {},
  LimitReached: {},
  Thinking: { input: CoachTurnInputSchema },
});

export const Model = Schema.Struct({
  datePicker: DatePicker.Model,
  draft: Schema.String,
  entries: Schema.Array(ChatEntry),
  stepper: Schema.Int,
  today: IsoDateSchema,
  turn: Turn,
});

export type ChatModel = typeof Model.Type;

const decodeCalendarDate = Schema.decodeSync(CalendarDateFromIsoString);

export const datePickerFrom = (today: string, min: string) =>
  DatePicker.init({
    id: CHAT_DATE_PICKER_ID,
    initialViewDate: decodeCalendarDate(min),
    minDate: decodeCalendarDate(min),
    today: decodeCalendarDate(today),
  });

export const init = (today: string): ChatModel => ({
  datePicker: datePickerFrom(today, today),
  draft: "",
  entries: [],
  stepper: 0,
  today,
  turn: Turn.Idle(),
});

export const liveBlock = (model: ChatModel): Option.Option<CoachBlock> => {
  const last = model.entries.at(-1);

  return last !== undefined &&
    ChatEntry.guards.Coach(last) &&
    Turn.guards.Idle(model.turn)
    ? Option.fromNullishOr(last.reply.block)
    : Option.none();
};
