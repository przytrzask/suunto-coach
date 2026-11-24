import { Dialog } from "@foldkit/ui";
import {
  IsoDateSchema,
  PlanIdSchema,
  PlanRecordSchema,
} from "@rat-stack/core/contracts";
import { Option, Schema } from "effect";
import { defineTaggedUnion } from "foldkit/schema";

import * as Chat from "./chat/model.js";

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

export const Connection = defineTaggedUnion({
  Checking: {},
  Connected: {},
  Disconnected: {},
  Unreachable: {},
});

export const DISCONNECT_DIALOG_ID = "disconnect-suunto";

export const DISCONNECT_URL = "/suunto/disconnect";

export const Model = Schema.Struct({
  chat: Chat.Model,
  connectUrl: Schema.String,
  connection: Connection,
  disconnectDialog: Dialog.Model,
  plans: Schema.Array(PlanRecordSchema),
  selected: Schema.Option(PlanIdSchema),
  suuntoNotice: Schema.Option(SuuntoNoticeSchema),
});

export type CoachModel = typeof Model.Type;

export const initialModel = (flags: CoachPageFlags): CoachModel => ({
  chat: Chat.init(flags.today),
  connectUrl: flags.connectUrl,
  connection: Connection.Checking(),
  disconnectDialog: Dialog.init({ id: DISCONNECT_DIALOG_ID }),
  plans: [],
  selected: Option.none(),
  suuntoNotice: flags.suuntoNotice,
});
