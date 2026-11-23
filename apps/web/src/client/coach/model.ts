import { DatePicker, Dialog, Listbox, RadioGroup } from "@foldkit/ui";
import {
  IsoDateSchema,
  PlanIdSchema,
  PlanRecordSchema,
} from "@rat-stack/core/contracts";
import { Option, Schema } from "effect";
import { CalendarDateFromIsoString } from "foldkit/calendar";
import { defineTaggedUnion } from "foldkit/schema";

import {
  DAYS_PICKER_ID,
  GOAL_PICKER_ID,
  STARTS_ON_PICKER_ID,
} from "./controls.js";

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

export const GoalFormEventSchema = Schema.Literals([
  "5k",
  "10k",
  "half-marathon",
  "marathon",
  "trail-race",
  "general-fitness",
]);

export type GoalFormEvent = typeof GoalFormEventSchema.Type;

export const goalFormEvents: Record<
  GoalFormEvent,
  { readonly sport: "run" | "trail-run"; readonly title: string }
> = {
  "10k": { sport: "run", title: "10 km" },
  "5k": { sport: "run", title: "5 km" },
  "general-fitness": { sport: "run", title: "General fitness" },
  "half-marathon": { sport: "run", title: "Half marathon" },
  marathon: { sport: "run", title: "Marathon" },
  "trail-race": { sport: "trail-run", title: "Trail race" },
};

export const GoalForm = Schema.Struct({
  daysPerWeek: Schema.String,
  event: GoalFormEventSchema,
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

export const DISCONNECT_DIALOG_ID = "disconnect-suunto";

export const DISCONNECT_URL = "/suunto/disconnect";

export const Model = Schema.Struct({
  connectUrl: Schema.String,
  connection: Connection,
  daysPicker: RadioGroup.Model,
  disconnectDialog: Dialog.Model,
  form: GoalForm,
  goalPicker: Listbox.Model,
  plans: Schema.Array(PlanRecordSchema),
  selected: Schema.Option(PlanIdSchema),
  startsOnPicker: DatePicker.Model,
  submission: Submission,
  suuntoNotice: Schema.Option(SuuntoNoticeSchema),
});

export type CoachModel = typeof Model.Type;

const decodeCalendarDate = Schema.decodeSync(CalendarDateFromIsoString);

export const initialModel = (flags: CoachPageFlags): CoachModel => {
  const today = decodeCalendarDate(flags.today);

  return {
    connectUrl: flags.connectUrl,
    connection: Connection.Checking(),
    daysPicker: RadioGroup.init({ id: DAYS_PICKER_ID }),
    disconnectDialog: Dialog.init({ id: DISCONNECT_DIALOG_ID }),
    form: {
      daysPerWeek: "4",
      event: "half-marathon",
      notes: "",
      startsOn: flags.today,
      weeks: "8",
    },
    goalPicker: Listbox.init({ id: GOAL_PICKER_ID }),
    plans: [],
    selected: Option.none(),
    startsOnPicker: DatePicker.init({
      id: STARTS_ON_PICKER_ID,
      initialViewDate: today,
      minDate: today,
      today,
    }),
    submission: Submission.Idle(),
    suuntoNotice: flags.suuntoNotice,
  };
};
