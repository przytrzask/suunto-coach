import { Dialog } from "@foldkit/ui";
import {
  IsoDateSchema,
  PlanIdSchema,
  PlanProgressSchema,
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

export const SignInNoticeSchema = Schema.Literals([
  "expired",
  "signed-in",
  "signed-out",
  "throttled",
  "unavailable",
]);

export type SignInNotice = typeof SignInNoticeSchema.Type;

export const CoachFlags = Schema.Struct({
  connectUrl: Schema.String,
  signInNotice: Schema.Option(SignInNoticeSchema),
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

export const Pane = defineTaggedUnion({
  Chat: {},
  Plan: { planId: PlanIdSchema },
});

export const Account = defineTaggedUnion({
  Checking: {},
  LinkSent: { email: Schema.String, expiresInMinutes: Schema.Int },
  SignedIn: { email: Schema.String },
  SignedOut: {
    email: Schema.String,
    refusal: Schema.Option(Schema.String),
    sending: Schema.Boolean,
  },
});

export const signedOut = (email = "") =>
  Account.SignedOut({ email, refusal: Option.none(), sending: false });

export const SIGN_OUT_URL = "/auth/sign-out";

export const SIGN_IN_EMAIL_ID = "sign-in-email";

export const DISCONNECT_DIALOG_ID = "disconnect-suunto";

export const DISCONNECT_URL = "/suunto/disconnect";

export const Activation = defineTaggedUnion({
  Idle: {},
  Refused: { message: Schema.String, planId: PlanIdSchema },
  Starting: { planId: PlanIdSchema },
});

export const Model = Schema.Struct({
  account: Account,
  activation: Activation,
  chat: Chat.Model,
  connectUrl: Schema.String,
  connection: Connection,
  disconnectDialog: Dialog.Model,
  drawerOpen: Schema.Boolean,
  pane: Pane,
  plans: Schema.Array(PlanRecordSchema),
  progress: Schema.Option(
    Schema.Struct({ planId: PlanIdSchema, progress: PlanProgressSchema })
  ),
  signInNotice: Schema.Option(SignInNoticeSchema),
  suuntoNotice: Schema.Option(SuuntoNoticeSchema),
});

export type CoachModel = typeof Model.Type;

export const initialModel = (flags: CoachPageFlags): CoachModel => ({
  account: Account.Checking(),
  activation: Activation.Idle(),
  chat: Chat.init(flags.today),
  connectUrl: flags.connectUrl,
  connection: Connection.Checking(),
  disconnectDialog: Dialog.init({ id: DISCONNECT_DIALOG_ID }),
  drawerOpen: false,
  pane: Pane.Chat(),
  plans: [],
  progress: Option.none(),
  signInNotice: flags.signInNotice,
  suuntoNotice: flags.suuntoNotice,
});
