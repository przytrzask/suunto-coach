import { Schema } from "effect";

import { CheckInSchema } from "./plan-record.js";
import { IsoDateSchema, PlanIdSchema, TrainingGoalSchema } from "./training.js";

export const CHAT_TEXT_MAX = 2000;

export const TRANSCRIPT_MAX_ENTRIES = 100;

const ChatText = Schema.String.check(Schema.isMaxLength(CHAT_TEXT_MAX));

const ChoiceLabel = Schema.NonEmptyString.check(Schema.isMaxLength(80));

export const ChoicesBlockSchema = Schema.TaggedStruct("Choices", {
  options: Schema.Array(ChoiceLabel).check(
    Schema.isMinLength(2),
    Schema.isMaxLength(8)
  ),
});

export const DatePickBlockSchema = Schema.TaggedStruct("DatePick", {
  label: ChoiceLabel,
  min: Schema.optionalKey(IsoDateSchema),
});

export const NumberPickBlockSchema = Schema.TaggedStruct("NumberPick", {
  label: ChoiceLabel,
  max: Schema.Int,
  min: Schema.Int,
  suggested: Schema.Int,
}).check(
  Schema.makeFilter(
    ({ max, min, suggested }) => min <= suggested && suggested <= max,
    { description: "a suggested number between min and max" }
  )
);

export const GoalCardBlockSchema = Schema.TaggedStruct("GoalCard", {
  goal: TrainingGoalSchema,
});

export const NextBlockCardBlockSchema = Schema.TaggedStruct("NextBlockCard", {
  checkIn: CheckInSchema,
  planId: PlanIdSchema,
});

export const CoachBlockSchema = Schema.Union([
  ChoicesBlockSchema,
  DatePickBlockSchema,
  NumberPickBlockSchema,
  GoalCardBlockSchema,
  NextBlockCardBlockSchema,
]);

export type CoachBlock = typeof CoachBlockSchema.Type;

export const CoachReplySchema = Schema.Struct({
  block: Schema.optionalKey(CoachBlockSchema),
  kind: Schema.Literals(["answer", "redirect"]),
  text: ChatText,
});

export type CoachReply = typeof CoachReplySchema.Type;

export const ChatEntrySchema = Schema.Union([
  Schema.Struct({ from: Schema.Literal("athlete"), text: ChatText }),
  Schema.Struct({ from: Schema.Literal("coach"), reply: CoachReplySchema }),
  Schema.Struct({ from: Schema.Literal("plan"), summary: ChatText }),
]);

export type ChatEntry = typeof ChatEntrySchema.Type;

export const TranscriptSchema = Schema.Array(ChatEntrySchema).check(
  Schema.isMaxLength(TRANSCRIPT_MAX_ENTRIES)
);

export type Transcript = typeof TranscriptSchema.Type;

export const CoachTurnInputSchema = Schema.Struct({
  message: Schema.optionalKey(
    Schema.NonEmptyString.check(Schema.isMaxLength(CHAT_TEXT_MAX))
  ),
  transcript: TranscriptSchema,
});

export type CoachTurnInput = typeof CoachTurnInputSchema.Type;

export const athleteMessages = (input: CoachTurnInput) =>
  input.transcript.filter((entry) => entry.from === "athlete").length +
  (input.message === undefined ? 0 : 1);
