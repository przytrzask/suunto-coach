import { Schema, SchemaTransformation } from "effect";

import { AthleteIdSchema } from "./training.js";

export const SIGN_IN_VERIFY_PATH = "/auth/verify";

export const SIGN_OUT_PATH = "/auth/sign-out";

export const EMAIL_MAX_LENGTH = 254;

const EMAIL_ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

export const EmailSchema = Schema.String.pipe(
  Schema.decodeTo(
    Schema.String.check(
      Schema.isMaxLength(EMAIL_MAX_LENGTH),
      Schema.isPattern(EMAIL_ADDRESS)
    ),
    SchemaTransformation.transform({
      decode: (input: string) => input.trim().toLowerCase(),
      encode: (email: string) => email,
    })
  ),
  Schema.brand("Email")
).annotate({ description: "An email address; case and spaces are ignored" });

export type Email = typeof EmailSchema.Type;

export const AccountSchema = Schema.Struct({
  athlete: AthleteIdSchema,
  email: EmailSchema,
});

export type Account = typeof AccountSchema.Type;

export const AccountStatusSchema = Schema.TaggedUnion({
  SignedIn: { email: EmailSchema },
  SignedOut: {},
});

export type AccountStatus = typeof AccountStatusSchema.Type;

export const SessionCookiesSchema = Schema.Struct({
  cookies: Schema.Array(Schema.Redacted(Schema.String)),
});

export type SessionCookies = typeof SessionCookiesSchema.Type;
