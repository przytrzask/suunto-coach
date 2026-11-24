# 0001: The server runs each chat turn over a typed transcript the browser holds

Accepted 2026-11-24.

## Context

A chat replaced the five-field goal form. RPC has no streaming, and a Worker request is the only place to run a turn. Chats are not saved until sign-in exists.

## Decision

- One `coachTurn` capability answers one turn: `{ transcript, message? }` → `CoachReply` (`text`, `kind: answer | redirect`, optional block: choices, date, number, or goal card).
- The browser holds athlete text and typed coach replies only. The server rebuilds the `Prompt` every turn, so a tampered transcript cannot inject tool calls or tool results.
- `runTurn` lives in core against `effect/ai`'s provider-neutral `LanguageModel`. Tool steps use `generateText` with `toToolkit([trainingSummary, listPlans])`; the closing step uses `generateObject(CoachReplySchema)` without tools. `generateObject` with a toolkit fails on a tool step ("No text content").
- The toolkit is read-only. Only the athlete's **Create plan** tap calls `requestPlan`.
- Limits come from `CoachChatConfig`: `CHAT_MAX_MESSAGES`, `CHAT_MAX_STEPS`, `CHAT_TURN_TIMEOUT_SECONDS`.

## Rejected

- The browser drives the tool loop: it would hold forgeable tool results and pay 2–3 round trips per turn.
- A Durable Object holds the conversation: saved chats are out of scope.
- A `CoachChat` port in the Anthropic adapter: the toolkit handlers and domain rules would move into the provider package.

## Consequences

- Truncating the transcript resets the message limit. That only resets the athlete's own chat and is accepted until sign-in.
- A turn takes about 10 s with tools.
- The coach's tools use `failureMode: "return"` (`toToolkit(caps, { failureMode })`). Invalid parameters and tool failures, such as Suunto being down, go back to Claude as the tool result, so it can correct the call or answer without the data. Only model errors and the timeout end a turn as `CoachUnavailable`. MCP and code mode keep the default `"error"`.
