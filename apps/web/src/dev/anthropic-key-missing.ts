import { Schema } from "effect";

export class AnthropicKeyMissing extends Schema.TaggedError<
  AnthropicKeyMissing,
  { readonly brand: unique symbol }
>()("AnthropicKeyMissing", {}) {
  override readonly message =
    "ANTHROPIC_API_KEY is not set. The coach chat and plan drafting call Claude in dev. Fix: add `ANTHROPIC_API_KEY` to `.env.local` and run `pnpm env:check`.";
}
