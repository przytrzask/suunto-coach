import { Schema } from "effect";

export class MailerUnavailable extends Schema.TaggedError<
  MailerUnavailable,
  { readonly brand: unique symbol }
>()("MailerUnavailable", { cause: Schema.Defect(), message: Schema.String }) {}
