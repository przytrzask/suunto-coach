import { Schema } from "effect";

export class ChatLimitReached extends Schema.TaggedError<
  ChatLimitReached,
  { readonly brand: unique symbol }
>()("ChatLimitReached", { limit: Schema.Int }) {
  override get message(): string {
    return `This chat reached its ${this.limit} messages. Start a new chat, or create a plan from the last goal card.`;
  }
}
