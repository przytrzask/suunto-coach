---
type: structure-outline
repos:
  - identifier: "suunto-coach"
    sha: eacf1d2cb9303f164ad02220ceb8d1868c804528
flow: "PRD then TDD, then outline and implement"
status: done
---

# Coach chat: implementation outline

Build from the domain outward. The new goal and plan shapes land first behind the existing form, so the app keeps working. Then comes the chat turn in core, then the chat UI in dev, then the eval, then the staging adapters and deploy. Sources: `04-prd-coach-chat.md` and `05-tdd-coach-chat.md`.

## Desired End State

On staging, a connected athlete chats with the coach, confirms a goal card, and gets a stored plan with phases and up to 4 detailed weeks that passed `checkPlan`. The plan is listed under **Your plans**. `pnpm eval:coach` passes before the deploy.

## Implementation Overview

- [x] Phase 1: Free-form goals and phased plans, behind the current form
- [x] Phase 2: `coachTurn` answers in core and with Claude
- [x] Phase 3: The chat replaces the form in dev
- [x] Phase 4: `pnpm eval:coach` measures the topic rule
- [x] Phase 5: `@rat-stack/plans` stores plans in D1 and drafts through a queue
- [x] Phase 6: Staging runs the chat end to end

## ✅ Phase 1: Free-form goals and phased plans, behind the current form

Everything else builds on the new schemas and rules. The form maps its fields onto the new goal, so the page and its tests keep passing while the domain changes.

### Change Outline

```diff
 packages/core/src/coaching/training.ts
 TrainingGoalSchema
-  event: GoalEventSchema, weeks 1..24
+  title ≤120, sports NonEmptyArray<Sport> unique, raceOn?: IsoDate (within last plan week), weeks 1..52
 PlanDraftSchema
+  phases: Array<PlanPhase> 1..8       PlanPhase = { name, fromWeek, toWeek, focus, weeklyMinutes: { low, high } }
   weeks: ≤ 4
-GoalEventSchema
```

```diff
 packages/core/src/coaching/plan-rules.ts
 PlanViolationSchema
+  PhasesDontCoverPlan { expectedWeeks, gapOrOverlapAt }
+  PhaseRampTooSteep  { phase, allowedMinutes, receivedMinutes }
 checkPlan
-  WrongWeekCount when weeks ≠ goal.weeks
+  WrongWeekCount when weeks ≠ min(goal.weeks, 4)
+  phases cover 1..goal.weeks, in order, no gaps or overlaps
+  phase.high ≤ floor(baseline × (1 + ramp)^toWeek)
```

Callers that follow the change:

```text
packages/coach-anthropic/src/prompt.ts   goal title/sports/raceOn; "phases for all weeks, detail weeks 1..min(n,4)"; new violation lines
apps/web/src/client/coach/                form keeps its controls; goalFromForm → { title: eventLabel, sports: ["run"|"trail-run"], … }; weeks max 52
apps/web/src/features/coach/view.ts       + phasesView; list label = goal.title
apps/web/src/features/coach/copy.ts       + text for the two new violations
apps/web/src/dev/fakes.ts                 templateDraft emits phases (removed in Phase 3)
packages/core/test/coaching/fixtures.ts   new goal and draft fixtures
```

Tests:

- `plan-rules.test.ts`: `it.prop` for `PhasesDontCoverPlan`, `PhaseRampTooSteep`, and the new `WrongWeekCount`, each with a planted bug.
- `training.test.ts`: `it.prop` for `raceOn` inside the last week, unique sports, and 1–52 weeks.
- `plan-machine.model.test.ts`: generators produce phased drafts.
- `prompt.test.ts`: the property covers phases and the detailed-week count.
- `coach.scene.test.ts`: the form still requests a plan with the mapped goal.

### Validation

#### Automated Verification

- [x] `pnpm --filter @rat-stack/core test`: rules, schema, and machine properties pass.
- [x] `pnpm --filter @rat-stack/coach-anthropic test`
- [x] `pnpm --filter @rat-stack/web test`
- [x] `pnpm turbo run check test build`

#### Manual Verification

- `pnpm dev` with `ANTHROPIC_API_KEY`: a 16-week form goal yields a plan with phases plus 4 detailed weeks.

## ✅ Phase 2: `coachTurn` answers in core and with Claude

This adds the server half of the chat, testable with no UI: one call turns a transcript into a typed `CoachReply`.

### Change Outline

```text
packages/core/src/coaching/
├── chat.ts            CoachReplySchema, ChatEntrySchema, TranscriptSchema (≤100 entries, text ≤2000), ChatLimitReached
├── chat-config.ts     CoachChatConfig: CHAT_MAX_MESSAGES, CHAT_MAX_STEPS, CHAT_TURN_TIMEOUT_SECONDS
├── chat-prompt.ts     COACH_CHAT_SYSTEM, toPrompt(transcript, message)
├── chat-tools.ts      coachToolkit = toToolkit([trainingSummary, listPlans])
├── chat-turn.ts       runTurn
└── coaching.ts        + trainingSummary, + coachTurn
packages/core/src/contracts.ts   + trainingSummaryContract, + coachTurnContract; coachingContracts += both
packages/coach-anthropic/src/chat-model.ts   anthropicChatModelLayer: Layer<LanguageModel, never, AnthropicCoachConfig | HttpClient>
.env.schema            + CHAT_MAX_MESSAGES=50, CHAT_MAX_STEPS=4, CHAT_TURN_TIMEOUT_SECONDS=30
```

```ts
CoachReply = {
  text: string
  kind: "answer" | "redirect"
  block?: Choices{ options: string[] ≤ 8 } | DatePick{ label, min? } | NumberPick{ label, min, max, suggested }
        | GoalCard{ goal: TrainingGoal }
}
ChatEntry = { from: "athlete"; text } | { from: "coach"; reply: CoachReply } | { from: "plan"; summary: string }

coachTurnContract    input { transcript, message: Option<string> }   // none = opening turn
                     output CoachReply
                     failure SuuntoNotConnected | ChatLimitReached | CoachUnavailable
trainingSummaryContract  readOnly; output { from, to, weeks: Array<{ weekStarting, minutes, sessions, sports }> }
```

```text
coachTurn(input)
  CurrentAthlete; TrainingHistory.connected? else SuuntoNotConnected
  runTurn
    athlete entries ≥ maxMessages → ChatLimitReached
    prompt = system + transcript as text (coach replies re-encoded as JSON) + message
    step 1..maxSteps: generateObject({ prompt, toolkit: coachToolkit, schema: CoachReplySchema })
      tool-calls → append response parts, continue
      else → GoalCard goal re-decoded with TrainingGoalSchema → CoachReply
    out of steps → CoachUnavailable
  timeout turnTimeout → CoachUnavailable
```

First, a spike in `chat-model.test.ts`: confirm that `generateObject` with a toolkit returns `finishReason: "tool-calls"` on a tool step instead of failing to decode. If it fails, tool steps use `generateText` and only the closing step uses `generateObject`.

Tests:

- `chat-turn.test.ts`: a model test over generated sequences of scripted `LanguageModel` responses. Properties: steps ≤ `maxSteps`, the limit refuses at 50, a returned goal card always decodes, a transcript entry never becomes a tool result, and a timeout maps to `CoachUnavailable`.
- `coaching.test.ts`: `trainingSummary` and `coachTurn` read only `CurrentAthlete`'s data; `coachTurn` refuses before Suunto connects.
- `chat-model.test.ts`: the canned `HttpClient` covers a tool round trip and an error mapping to `CoachUnavailable`.

### Validation

#### Automated Verification

- [x] `pnpm --filter @rat-stack/core test`
- [x] `pnpm --filter @rat-stack/coach-anthropic test`
- [x] `pnpm env:check`
- [x] `pnpm turbo run check test build`

#### Manual Verification

- None. The UI arrives in Phase 3.

## ✅ Phase 3: The chat replaces the form in dev

This delivers the athlete-facing result in local dev with real Claude.

### Change Outline

```text
apps/web/src/client/coach/
├── chat/
│   ├── model.ts     Chat.Model { entries, draft, turn: Idle|Thinking|Failed{retry}|LimitReached, datePicker, stepper }
│   ├── message.ts   Typed, Sent, Picked{Choice|Date|Number}, ClickedCreatePlan, ClickedChange, ClickedRetry, ClickedNewChat,
│   │                GotTurn{reply}, FailedTurn{reason}, GotDatePickerMessage; OutMessage ConfirmedGoal | ClickedViewPlan
│   ├── update.ts    Chat.update; Chat.planChanged(record) → plan entry
│   └── command.ts   SendTurn({ transcript, message })
├── model.ts         - form, goalPicker, daysPicker, startsOnPicker, submission; + chat
├── message.ts       - form Messages; + GotChatMessage
└── update.ts        + foldChat; LoadedStatus(connected) → SendTurn opening; ConfirmedGoal → RequestPlan;
                     PolledPlan / RequestedPlan → Chat.planChanged
apps/web/src/features/coach/
├── chat-view.ts     entries, live block (last coach reply only), goal card, composer, plan entries
├── view.ts          not connected → connect screen (no chat); connected → chat + Your plans
├── styles.ts        bubbles, block, card, composer, connect screen
└── copy.ts          fixed chat strings
apps/web/src/dev/
├── backend.ts       always anthropicCoachLayer + anthropicChatModelLayer; missing key → defect in fence grammar
└── fakes.ts         - devCoachLayer, templateDraft
```

Component tree:

```text
<main>
  connection ≠ Connected → <ConnectScreen> [Connect Suunto]
  connection = Connected →
    <Chat>
      entries.map(Entry)        coach bubble + block (live only if last) | athlete bubble | plan status line
      turn = Thinking → "…"     Failed → [Try again]   LimitReached → [New chat]
      <Composer>
    <YourPlans> list (goal.title) + planView (rationale, phases, weeks)
  <DisconnectDialog>
```

Tests:

- `coach-chat.scene.test.ts` replaces the form scenes: connect screen without chat, opening `SendTurn` after `LoadedStatus`, a choice tap sends a turn, only the last block is live, the goal card's **Create plan** issues `RequestPlan`, plan outcomes appear as entries, `ChatLimitReached` shows **New chat**, and a failed turn retries the same input.
- `coach.scene.test.ts` keeps the connect, disconnect and rejected-plan scenes, adapted.
- `production-bundle.test.ts` is unchanged and still passes.
- `apps/web/e2e/coach-chat.e2e.ts` replaces the form e2e and needs the key. Loose assertions: a goal card appears within a few turns, **Create plan** leads to a ready plan.

### Validation

#### Automated Verification

- [x] `pnpm --filter @rat-stack/web test`
- [x] `pnpm turbo run check test build`
- [x] The e2e run through the `mcp__e2e` session or the e2e runner, with `ANTHROPIC_API_KEY` set.

#### Manual Verification

- `pnpm dev` without the key: startup fails with the fence message.
- `pnpm dev` with the key: Ironman and half-marathon conversations reach a goal card; a Polish conversation answers in Polish; "write me a poem" gets a redirect; the plan ready message shows phases and week 1.

## ✅ Phase 4: `pnpm eval:coach` measures the topic rule

This turns the topic rule into a number before anything ships.

### Change Outline

```text
packages/coach-anthropic/eval/
├── cases.ts   ~40 cases { transcript, message, expect: redirect | answer+language | judge }
└── run.ts     runTurn with anthropicChatModelLayer + fixed fake TrainingHistory/PlanStore layers;
               exact checks on kind and language; Haiku judge for { judge } cases; table; exit 1 below 95%
package.json   + "eval:coach": "varlock run -- pnpm --filter @rat-stack/coach-anthropic eval"
skills/ship/references/project.md   + run `pnpm eval:coach` before a staging deploy
```

The eval is excluded from `test`, `check`, and lefthook.

### Validation

#### Automated Verification

- [x] `pnpm turbo run check test build`: the eval stays out of the gate.
- [x] `pnpm eval:coach` exits 0 (40/40).

#### Manual Verification

- Read the failing rows, if any, and decide whether to tune the prompt. The final run had none; the prompt is unchanged.

## ✅ Phase 5: `@rat-stack/plans` stores plans in D1 and drafts through a queue

These are the staging adapters, built and tested before any wiring.

### Change Outline

```text
packages/plans/                    @rat-stack/plans (scaffold copied from packages/suunto)
├── src/d1-schema.ts               plans(id PK, athlete, created_at, goal JSON, status JSON); index (athlete, created_at)
├── src/d1-plan-store.ts           PlansDatabase; d1PlanStoreLayer: PlanStore, every query WHERE athlete = ?
├── src/plan-run-message.ts        PlanRunMessageSchema { planId, athlete }
├── src/queue-plan-runs.ts         queuePlanRunsLayer: PlanRuns (write binding send)
├── src/plan-run-consumers.ts      runQueuedPlan(body): read → Pending? runPlanMachine : skip
│                                  failDeadPlan(body): PlanStore.fail(planId, CoachUnavailable)
├── migrations/                    drizzle-generated
└── test/
```

`runPlanMachine` and the policy decode move out of `local-plan-runs.ts` into a shared core helper. `localPlanRunsLayer` and the consumer then build runs the same way.

Tests:

- `d1-plan-store.test.ts` (`@alchemy.run/test`): two athletes never see each other's plans; goal and status round-trip through JSON.
- `plan-run-consumers.test.ts` (`it.effect`, memory store, fake coach): a settled plan is skipped, a pending plan reaches `Ready`, a dead letter marks `Failed{CoachUnavailable}`.
- The `no-core-adapters` and boundary rules pass for the new package.

### Validation

#### Automated Verification

- [x] `pnpm --filter @rat-stack/plans test`
- [x] `pnpm turbo run check test build`

#### Manual Verification

- [x] Review the generated migration SQL (`packages/plans/migrations/20261124110448_sleepy_captain_flint/migration.sql`). Confirmed by the owner.

## ✅ Phase 6: Staging runs the chat end to end

This wires the adapters into the Worker and deploys to the `prod` stage, which serves as staging.

### Change Outline

```diff
 apps/api/src/rpc-worker.ts
-const backendLayer = Layer.mergeAll(suuntoLayer, unconfiguredLayer)
+const backendLayer = Layer.mergeAll(suuntoLayer, d1PlanStoreLayer, queuePlanRunsLayer,
+                                    anthropicCoachLayer, anthropicChatModelLayer, CoachChatConfig.layer)
+consumeQueueMessages(planRunsQueue, { batchSize: 1, maxRetries: 2, deadLetterQueue: planRunsDead }, runQueuedPlan)
+consumeQueueMessages(planRunsDead, failDeadPlan)
 apps/api/src/backend.ts        coachTurn and trainingSummary come with coachingCapabilities
-apps/api/src/unconfigured.ts
 apps/infra / Worker props      + plans-d1, plan-runs, plan-runs-dead; ANTHROPIC_API_KEY secret; COACH_* / CHAT_* bindings
```

Tests:

- `apps/api/test/backend.test.ts`: `/rpc` serves `coachTurn` with the cookie athlete, using a fake `LanguageModel` layer.

### Validation

#### Automated Verification

- [x] `pnpm turbo run check test build`
- [x] `pnpm eval:coach`: 39/40 and 40/40 after the tool fix (before it: 37/40, 40/40, 37/40). The remaining miss is the Polish `availability` case answered in English.
- [x] `pnpm infra:plan` (run as `varlock run -- pnpm --filter @rat-stack/infra plan --stage prod`): 6 creates, 2 updates (`RpcBackend`, `Website`), suunto resources noop; no replacement or deletion.

#### Manual Verification

- [x] Approve and run the deploy: done 2026-11-24, 8 resources succeeded. Staging: `https://suuntocoach-website-prod-anhsbqqknvjsdngl.przytrzask.workers.dev`. A smoke check over `/rpc` passed: `listPlans` returned `[]` from `plans-d1`, and `coachTurn` refused with `SuuntoNotConnected` for an unconnected cookie.
- [x] On staging: connect Suunto, chat to a goal card, create the plan, see it ready with phases, reload, and find it under **Your plans**.
- [x] Check the Worker logs for the queue consumer run. Confirmed by the owner.

## Notes from Phases 1–3

Read these before Phase 4.

- **Env:** `pnpm dev` and the e2e app run through `varlock run`, which loads `.env.local`. Any script that needs `ANTHROPIC_API_KEY` must too. `eval:coach` is already planned as `varlock run -- …`.
- **Stale builds:** `pnpm dev` builds the workspace packages `apps/web` imports first. Other scripts that import `@rat-stack/core` read `packages/core/dist`, so build core before running them.
- **Anthropic codec:** it rewrites `Schema.NonEmptyArray` (a tuple with a rest element) into a shape Claude never sends. Use `Schema.Array(...).check(Schema.isMinLength(1))` in any schema the model returns. A canned goal-card reply in `packages/coach-anthropic/test/chat-model.test.ts` covers this.
- **Turn loop:** `runTurn` uses `generateText` for tool steps and `generateObject(CoachReplySchema)` to close. A turn takes about 10 s with tools. `coachTurn` logs `Coach turn failed` with `failure` and `phase` only, never chat content.
- **Failure phases:** `CoachUnavailable.phase` now includes `timeout`. The chat shows "I didn't answer in time." only for that phase and "I couldn't answer that." for everything else.
- **e2e:** the tests share one dev backend with global Suunto state, so `e2e.config.ts` runs one worker with a 360 s deadline. Run them with `pnpm --filter @rat-stack/web test:e2e`; they need the key.
- **Manual checks:** Phase 3's Polish conversation was confirmed by hand. The redirect check ("write me a poem") moves into Phase 4's eval.

## Notes from Phase 4

- **Running:** `eval/` sits outside `src`, runs with Node's built-in type stripping (`node eval/run.ts`), and is type-checked through its own `eval/tsconfig.json` (`allowImportingTsExtensions`). The package `typecheck` checks both projects. `eval:coach` builds `@rat-stack/coach-anthropic...` with turbo first, so the core and adapter `dist` are fresh.
- **Transient errors:** Anthropic returned retryable status errors (429/529) when several turns ran at once. The eval runs 3 cases at a time and retries a turn twice when its `AiError` is retryable. Those retries never hide a topic miss: anything still failing counts as `FAIL` and shows the `AiError` reason.
- **Judge:** `claude-haiku-5-5`. Write each `judge` criterion as "fail only if …"; Haiku grades a vague criterion strictly. The first run failed a correct goal-card offer because of this.
- **Language check:** exact, by Polish letters (`ąćęłńóśźż`), so it suits 2–3 sentence replies only.
- **Cost:** a run takes about 1 minute and makes roughly 120 Claude calls.

## Notes from Phase 5

- **D1 test without `@alchemy.run/test`:** that package is pinned in `pnpm-workspace.yaml` but no package depends on it, so adding it would change dependencies, which needs owner sign-off. `test/sqlite-d1.ts` hands `Drizzle.D1` a `D1Database` facade over `node:sqlite` with the generated migration applied. `d1-plan-store.test.ts` is a model test: generated call sequences must answer exactly like `memoryPlanStoreLayer`. Planted bugs (read without athlete, settle a non-pending plan, consumer ignoring status) all fail it.
- **Consumers take decoded messages:** `runQueuedPlan` and `failDeadPlan` take a `PlanRunMessage`. The `no-unknown-parameters` lint rule bans raw bodies. Phase 6 wires them as `consumeQueueMessages(PlanRunsQueue, props, consumePlanRunMessages(runQueuedPlan))`. `consumePlanRunMessages` (in `@rat-stack/plans/queue`) decodes each body and drops a malformed one with a log.
- **Dead letters stay athlete-scoped:** `failDeadPlan` reads the plan as the message's athlete and fails it only while `Pending`.
- **Queue resources:** `PlanRunsQueue` (`plan-runs`) and `DeadPlanRunsQueue` (`plan-runs-dead`) live in `@rat-stack/plans/queue`. `PlansDatabase` (`plans-d1`) lives in `@rat-stack/plans/d1`.
- **Send failure:** `queuePlanRunsLayer` needs `PlanStore`. When `send` fails it logs and marks the plan `Failed{CoachUnavailable}`, so the plan never hangs in `Pending`. Only Phase 6's Worker test covers this layer.
- **Core helper:** `planRunSettings` and `runPlan(record)` live in `packages/core/src/coaching/plan-run.ts`. Both `localPlanRunsLayer` and the consumer use them.
- **Migration:** generated with `drizzle-kit` `1.0.0-rc.5` (from `packages/database`) into `packages/plans/migrations/`, the folder `Drizzle.Schema("plans-d1-schema")` reads at deploy.

## Notes from Phase 6

- **Stage:** `pnpm infra:plan` / `infra:deploy` run bare `alchemy plan|deploy`, which defaults to stage `live_$USER` and plans a whole second Stack. Pass `--stage prod` and run under `varlock run` so `ANTHROPIC_API_KEY` and `SUUNTO_TOKEN_KEY` reach the plan: `pnpm exec varlock run -- pnpm --filter @rat-stack/infra deploy --stage prod`.
- **Secrets:** no infra edit was needed. Alchemy binds every `Config` the Worker reads at init (`ANTHROPIC_API_KEY`, `COACH_*`, `CHAT_*`, `PLAN_*`) into the Worker env at plan time, like `SUUNTO_TOKEN_KEY`. A plan without the key fails with a `ConfigError`.
- **Resources:** `plans-d1`, `plan-runs`, `plan-runs-dead` and both consumers come from the Worker init (`consumeQueueMessages` creates the Consumer). `provider-coverage.test.ts` asserts they are declared.
- **Consumers:** `plan-runs` uses `batchSize: 1, maxRetries: 2` and dead-letters to `plan-runs-dead`, whose consumer marks the plan `Failed{CoachUnavailable}`. A handler failure retries the whole batch.
- **Eval blocker (fixed):** `coachTools` now uses `failureMode: "return"`. Before that, Claude sometimes calls `trainingSummary` with `weeks` outside 1–12. The toolkit tools use `failureMode: "error"`, so the `ToolParameterValidationError` ends the turn as `CoachUnavailable` instead of returning to Claude. Two of the three eval runs failed `code` and `stocks` this way; one run missed the Polish `availability` case.

## Open Questions

- Effect UI migration stays out of this work; revisit when Effect-TS/ui#259 (upgrade guide) and #255 (date components) close.

- Settled in Phase 2: `generateObject` with a toolkit fails on a tool step ("No text content"), so tool steps use `generateText` and the closing step uses `generateObject` without tools. The closing step always answers, so the step cap ends the tool loop instead of failing the turn. `generateObject` decodes with the full `CoachReplySchema` (the Anthropic codec stays authoritative for constraints JSON Schema cannot express), so no separate goal-card re-decode is needed.
- `skills/ship/references/project.md` describes rat-stack's `deploy:plan`/`deploy:prod`, but this repo exposes `infra:plan`/`infra:deploy`. Phase 6 uses `infra:*`, as `AGENTS.md` says.
