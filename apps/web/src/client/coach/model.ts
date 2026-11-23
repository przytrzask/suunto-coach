import {
  GoalEventSchema,
  IsoDateSchema,
  PlanIdSchema,
  PlanRecordSchema,
} from "@rat-stack/core/contracts";
import { Option, Schema } from "effect";
import { defineTaggedUnion } from "foldkit/schema";

export const SuuntoNoticeSchema = Schema.Literals([
  "connected",
  "denied",
  "disconnected",
  "expired",
  "rejected",
  "unavailable",
]);

export type SuuntoNotice = typeof SuuntoNoticeSchema.Type;

export const CoachFlags = Schema.Struct({
  connectUrl: Schema.String,
  suuntoNotice: Schema.Option(SuuntoNoticeSchema),
  today: IsoDateSchema,
});

export type CoachPageFlags = typeof CoachFlags.Type;

export const GoalForm = Schema.Struct({
  daysPerWeek: Schema.String,
  event: GoalEventSchema,
  notes: Schema.String,
  startsOn: Schema.String,
  weeks: Schema.String,
});

export type GoalFormValues = typeof GoalForm.Type;

export const Connection = defineTaggedUnion({
  Checking: {},
  Connected: {},
  Disconnected: {},
  Unreachable: {},
});

export const Submission = defineTaggedUnion({
  Idle: {},
  Refused: { message: Schema.String },
  Submitting: {},
});

export const Model = Schema.Struct({
  connectUrl: Schema.String,
  connection: Connection,
  form: GoalForm,
  plans: Schema.Array(PlanRecordSchema),
  selected: Schema.Option(PlanIdSchema),
  submission: Submission,
  suuntoNotice: Schema.Option(SuuntoNoticeSchema),
});

export type CoachModel = typeof Model.Type;

export const initialModel = (flags: CoachPageFlags): CoachModel => ({
  connectUrl: flags.connectUrl,
  connection: Connection.Checking(),
  form: {
    daysPerWeek: "4",
    event: "half-marathon",
    notes: "",
    startsOn: flags.today,
    weeks: "8",
  },
  plans: [],
  selected: Option.none(),
  submission: Submission.Idle(),
  suuntoNotice: flags.suuntoNotice,
});
