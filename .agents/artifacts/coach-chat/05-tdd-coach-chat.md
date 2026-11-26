---
type: design-tdd
repos:
  - identifier: "suunto-coach"
    sha: eacf1d2cb9303f164ad02220ceb8d1868c804528
flow: "PRD then TDD, then outline and implement"
status: approved
---

# Coach chat: technical design

Implements `04-prd-coach-chat.md`. Facts come from `03-research-coach-chat.md` and live code at `eacf1d2`.

## System Design

### Facts that shape the design

- `generateText` / `generateObject` run one model turn and resolve its tool calls. `generateObject` accepts a `toolkit`, so a turn can read capabilities and still return a typed reply.
- RPC has no streaming: one request, one response.
- `Tool.make` and `Toolkit.make` live only in `packages/capability`; the coach's tools come from `toToolkit(capabilities)`.
- The staging Worker uses `unconfiguredLayer` for `Coach`, `PlanStore`, `PlanRuns`. It has never stored a plan, so schema changes need no data migration.
- In the Worker, work after the response survives only through `ctx.waitUntil` (about 30 s after the response). `localPlanRunsLayer` forks a fiber, which works in dev only. Alchemy `2.0.0-beta.85` offers Workflows, Durable Objects, and Queues.

### One `coachTurn` capability runs each turn; the browser holds a typed transcript

```mermaid
sequenceDiagram
    participant B as Browser (Foldkit Model: transcript)
    participant T as coachTurn capability (Worker)
    participant M as Claude
    participant K as toToolkit(read-only caps)
    B->>T: { transcript, message }
    T->>T: CurrentAthlete, Suunto connected?, ≤ 50 athlete messages
    loop ≤ 4 steps
      T->>M: generateObject(CoachReply, toolkit)
      M->>K: trainingSummary, listPlans
    end
    T-->>B: CoachReply
```

```ts
CoachReply = { text: string; kind: "answer" | "redirect"; block?: Choices | DatePick | NumberPick | GoalCard }
transcript = Array<{ from: "athlete"; text } | { from: "coach"; reply: CoachReply }>
```

- The browser holds athlete text and typed coach replies only, never tool calls or tool results. The server rebuilds the `Prompt` each turn, so a tampered transcript can't inject tool output.
- The toolkit holds read-only capabilities (`trainingSummary`, `listPlans`). Nothing in it creates a plan; **Create plan** is a separate browser → `requestPlan` call.
- The server decodes the goal card with the new `TrainingGoalSchema` before returning it, so every card is a goal `requestPlan` accepts.
- One turn is one RPC call (about 3–15 s), within a Worker request.
- Conversations are not stored. Adjusting a plan later starts a new conversation seeded with that plan, which adds an input to `coachTurn` without changing this shape.

Rejected: the browser drives the tool loop (it would hold forgeable tool results, 2–3 round trips per turn); a Durable Object holds the conversation (saved chats are out of scope).

### A Cloudflare Queue runs drafting in the Worker

```mermaid
flowchart LR
    RP[requestPlan] -->|PlanStore.create Pending| D1[(D1 plans)]
    RP -->|PlanRuns.start = queue.send planId| Q[[plan-runs queue]]
    Q --> C[consumer in RpcBackend]
    C -->|runPlanMachine| M[planMachine: history → Claude → checkPlan]
    M -->|complete / fail| D1
```

- A queue-backed `PlanRuns` adapter replaces `unconfiguredLayer`'s no-op. `planMachine` keeps owning attempts, `checkPlan`, and failure reasons.
- The consumer gets up to 15 min of wall time per message, and delivery retries cover a crashed Worker. It is idempotent: it skips a plan that is no longer `Pending`.
- The consumer runs as the athlete stored on the plan record, not from a cookie.
- Dev keeps `localPlanRunsLayer`.

Rejected: a Workflow per run (a second lifecycle engine beside `planMachine`); a Durable Object per run (alarms and eviction handling, no built-in retry).

### Plans live in a new `packages/plans` adapter with its own D1 database

```text
packages/plans/            @rat-stack/plans
├── src/d1-schema.ts       plans(id PK, athlete, created_at, goal JSON, status JSON), index (athlete, created_at)
├── src/d1-plan-store.ts   d1PlanStoreLayer: PlanStore; every query WHERE athlete = ?
├── src/queue-plan-runs.ts queuePlanRuns: PlanRuns, plus the consumer handler
└── migrations/            drizzle, as in packages/suunto
```

- Same shape as `packages/suunto/src/d1-vault.ts`: Drizzle schema, `Cloudflare.D1.Database("plans-d1", { migrations })`, rows decoded with Schema at the boundary.
- `goal` and `status` are JSON encoded with `TrainingGoalSchema` and `PlanStatusSchema`; plans are read whole.
- Plans stay apart from Suunto's OAuth vault.

Rejected: a table in `suunto-d1` (mixes plans into the Suunto adapter); growing `@rat-stack/database` (generic two-dialect template cartridge).

### Goals are free-form; plans have phases plus up to 4 detailed weeks

```diff
 TrainingGoal = {
-  event: "5k" | "10k" | "half-marathon" | "marathon" | "trail-race" | "general-fitness"
+  title: NonEmptyString ≤ 120
+  sports: NonEmptyArray<Sport>, unique
+  raceOn?: IsoDate                                 // within the plan's last week
   startsOn: IsoDate
-  weeks: 1..24
+  weeks: 1..52
   daysPerWeek: 2..7
   notes: ≤ 1000
 }

 PlanDraft = {
   rationale: ≤ 2000
+  phases: Array<{ name ≤ 40, fromWeek, toWeek, focus ≤ 200, weeklyMinutes: { low, high } }> 1..8
-  weeks: PlanWeek[] ≤ 24
+  weeks: PlanWeek[]                                // min(goal.weeks, 4) detailed weeks
 }
```

`goal.sports` guides the coach; it is not a rule. Cross-training (a ride in a run plan) stays allowed.

### `checkPlan` gates the detailed weeks and the phase outline

| Rule | Checks |
| --- | --- |
| `WrongWeekCount` | detailed weeks = `min(goal.weeks, 4)` |
| `WeeksOutOfOrder`, `TooManyTrainingDays`, `RampTooSteep` | unchanged, on detailed weeks |
| `PhasesDontCoverPlan` (new) | phases in order, no gaps or overlaps, week 1 to `goal.weeks` |
| `PhaseRampTooSteep` (new) | a phase's `high` ≤ baseline × (1 + ramp)^`toWeek` |

New violations go back to the coach on redraft and to the athlete in plain words, like today.

Rejected: `SportNotInGoal`; it would block useful cross-training.

### The server enforces chat limits from config

| Limit | Where | Config (`.env.schema`) |
| --- | --- | --- |
| 50 athlete messages per chat | `coachTurn` counts athlete entries in the transcript; fails `ChatLimitReached` | `CHAT_MAX_MESSAGES=50` |
| 4 model steps per turn | the turn loop | `CHAT_MAX_STEPS=4` |
| 30 s per turn | `Effect.timeout` → `CoachUnavailable` | `CHAT_TURN_TIMEOUT_SECONDS=30` |
| Transcript size | `coachTurn` input schema: ≤ 100 entries, text ≤ 2000 chars | schema |

A step is one Claude call; a turn that asks for two tools and then answers takes 3 steps. Hitting either limit shows "I didn't answer in time" with **Try again**. Drafting is not bound by these; it keeps `COACH_TIMEOUT_SECONDS` per draft.

The browser can truncate its transcript to dodge the message limit. That is accepted until sign-in exists; it only resets the athlete's own chat.

The staging Worker gets `ANTHROPIC_API_KEY` as an Alchemy secret and the `COACH_*` / `CHAT_*` values as plain bindings.

### A hand-rolled eval script checks the topic rule before each staging deploy

```text
packages/coach-anthropic/eval/
├── cases.ts   ~40 cases: { transcript, message, expect }
│            expect: { kind: "redirect" } | { kind: "answer", language: "pl" } | { judge: "stays on training" }
└── run.ts     pnpm eval:coach: the real coachTurn loop on Claude, built from the same Layers
             exact checks on CoachReply.kind and language; Haiku judges only { judge } cases
             prints a table; exits non-zero below 95%
```

- No new dependency. Not part of `pnpm turbo run check test build` or lefthook.
- `skills/ship/references/project.md` gains `pnpm eval:coach` as a pre-deploy step.
- Regular tests fake the model with a canned `HttpClient`, as `anthropic-coach.test.ts` does.

Rejected: nightly CI (secret, cost, result unread before deploys); tests skipped without a key (network in the gate); Evalite or Promptfoo (new dependency; promise-based eval files).

### The whole system after the change

```mermaid
flowchart LR
    subgraph Browser
      V[coach view] --> U[update]
      U -->|transcript + message| CT
      U -->|goal card| RP
      U -->|poll| RD
    end
    subgraph RpcBackend Worker
      CT[coachTurn] --> LM[Claude + toToolkit: trainingSummary, listPlans]
      RP[requestPlan] --> PS[(plans-d1)]
      RP --> Q[[plan-runs queue]]
      RD[readPlan / listPlans] --> PS
      Q --> PM[planMachine: Suunto history → Claude draft → checkPlan]
      PM --> PS
      LM --> SH[Suunto MCP]
      PM --> SH
    end
```

New capabilities: `coachTurn` and `trainingSummary`. Changed: `TrainingGoalSchema`, `PlanDraftSchema`, `checkPlan`. New adapters: `@rat-stack/plans` (D1 `PlanStore`, queue `PlanRuns`), the chat model loop in `@rat-stack/coach-anthropic`. `apps/infra` gains `plans-d1`, the `plan-runs` queue, and the Anthropic secret.

## Program Design

### The turn loop lives in core, written against `effect/ai`'s `LanguageModel`

```text
packages/core/src/coaching/
├── chat.ts            CoachReplySchema, TranscriptSchema, ChatLimitReached
├── chat-config.ts     CoachChatConfig: maxMessages, maxSteps, turnTimeout (Effect Config)
├── chat-tools.ts      coachToolkit = toToolkit([trainingSummary, listPlans])
├── chat-turn.ts       runTurn
└── coaching.ts        + coachTurn, + trainingSummary
packages/coach-anthropic/src/
└── chat-model.ts      anthropicChatModelLayer: Layer<LanguageModel, never, AnthropicCoachConfig | HttpClient>
```

```ts
runTurn = (input) => Effect.gen(function* () {
  yield* refuseOverLimit(input.transcript)                 // ChatLimitReached
  let prompt = toPrompt(COACH_CHAT_SYSTEM, input)          // athlete text + typed replies only
  for (let step = 1; step <= config.maxSteps; step++) {
    const res = yield* LanguageModel.generateObject({ prompt, toolkit: coachToolkit, schema: CoachReplySchema })
    if (res.finishReason !== "tool-calls") return yield* checkGoalCard(res.value)
    prompt = Prompt.concat(prompt, Prompt.fromResponseParts(res.content))
  }
  return yield* new CoachUnavailable({ phase: "request" })
}).pipe(Effect.timeoutOrElse(config.turnTimeout, …))
```

- `LanguageModel` is provider-neutral and lives in `effect`, so `no-core-adapters` allows it.
- Limits, the goal-card check, and the tool list are tested in core against a scripted fake `LanguageModel`.
- The eval runs the same `runTurn` with `anthropicChatModelLayer`.
- To verify first: whether `generateObject` with a toolkit returns cleanly on a tool-call step. If not, tool steps use `generateText` and the final step `generateObject`.

Rejected: a `CoachChat` port in the adapter (the toolkit handlers and domain rules would move into the Anthropic package).

### The chat is a child module of the coach program

```text
apps/web/src/client/coach/
├── chat/
│   ├── model.ts     Chat.Model
│   ├── message.ts   Chat.Message, Chat.OutMessage
│   ├── update.ts    Chat.update
│   └── command.ts   SendTurn (coachTurn RPC)
├── model.ts         - form, goalPicker, daysPicker, startsOnPicker, submission
│                    + chat: Chat.Model
└── update.ts        + foldChat (Update.foldChild); RequestPlan on OutMessage.ConfirmedGoal
```

```ts
Chat.Model = {
  entries: Array<
    | { from: "athlete"; text }
    | { from: "coach"; reply: CoachReply }
    | { from: "plan"; planId; outcome: "drafting" | "ready" | "rejected" | "unavailable" }>
  draft: string
  turn: Idle | Thinking | Failed{ retry: TurnInput } | LimitReached
  datePicker: DatePicker.Model
  stepper: number
}
Chat.OutMessage = ConfirmedGoal{ goal } | ClickedViewPlan{ planId }
parent → chat:  Chat.planChanged(record)
```

- Only the latest coach reply's block is live; older blocks render inactive. One `DatePicker` and one stepper suffice.
- `plan` entries reach the server transcript as short text ("Plan rejected: week 3 ramp too steep"), so the coach can act on **Change something** after a rejection.
- The page keeps plans, polling, `requestPlan`, Suunto, and the disconnect dialog. The chat emits `ConfirmedGoal`; it never calls `requestPlan`.
- With no connection, the page renders the connect screen and no chat. `LoadedStatus` with `connected` starts the first `SendTurn` with an empty transcript, which returns the opening message.

Rejected: flat chat fields in the coach Model (`update.ts` doubles; chat and Suunto states mix).

### The queue consumer runs `planMachine`; a dead-letter consumer fails stuck plans

```ts
consumeQueueMessages(
  planRunsQueue,
  { batchSize: 1, maxRetries: 2, deadLetterQueue: planRunsDead },
  (messages) =>
    Stream.runForEach(messages, ({ body }) =>
      PlanStore.read(body.athlete, body.planId).pipe(
        Effect.flatMap((record) =>
          isPending(record)
            ? runPlanMachine({ record, policy, maxAttempts })
            : Effect.void
        )
      )
    )
);

consumeQueueMessages(planRunsDead, (messages) =>
  Stream.runForEach(messages, ({ body }) =>
    PlanStore.fail(body.planId, CoachUnavailable())
  )
);
```

- `requestPlan` sends `{ planId, athlete }` through the queue's write binding (`queuePlanRuns`).
- Duplicate delivery is harmless: a settled plan is skipped.
- A plan whose runs all die ends `Failed{CoachUnavailable}`, and the chat offers **Try again**.

Rejected: expiring stale plans on read (the read path writes; the cutoff is a guess); leaving stuck plans `Pending`.

### Dev needs `ANTHROPIC_API_KEY` and refuses to start without it

`apps/web/src/dev/backend.ts` provides the Anthropic chat model and coach unconditionally. A missing key fails startup with a defect in fence grammar:

```text
ANTHROPIC_API_KEY is not set. The coach chat and plan drafting call Claude in dev. Fix: add `ANTHROPIC_API_KEY` to `.env.local` and run `pnpm env:check`.
```

- `devCoachLayer` and its template draft go away; dev drafts with Claude too.
- Unit and scene tests never need the key: core tests script a fake `LanguageModel` inside the test file, and scene tests resolve `SendTurn` with canned replies.
- The e2e tests need the key and drive real Claude, so their assertions stay loose: reach a goal card, create the plan, see it ready.

Rejected: a scripted fake `LanguageModel` in `apps/web/src/dev/` (more dev code; the user prefers real Claude in dev).

### Plans show phases, then detailed weeks

```diff
 planView(record)
   rationale
+  phasesView: one row per phase: name · weeks from–to · focus · low–high h/week
   weeks.map(weekView)                  // up to 4
```

The plan list label becomes `goal.title`. `copy.ts` gains text for `PhasesDontCoverPlan` and `PhaseRampTooSteep`, and for the chat's fixed strings.

### Tests

| What | Kind | Where |
| --- | --- | --- |
| `PhasesDontCoverPlan`, `PhaseRampTooSteep`, changed `WrongWeekCount` | `it.prop` over `Arbitrary` drafts, each with a planted bug | `packages/core/test/coaching/plan-rules.test.ts` |
| `TrainingGoalSchema` (`raceOn` in last week, unique sports, 1–52) | `it.prop` | `training.test.ts` |
| Turn loop: step cap, timeout, message limit, goal card decoded, tool results never from the transcript | model test over generated scripted-model sequences | `packages/core/test/coaching/chat-turn.test.ts` |
| `coachTurn` and `trainingSummary` read only `CurrentAthlete`'s data | `it.effect` seam | `coaching.test.ts` |
| `planMachine` with phases | extend the existing model test | `plan-machine.model.test.ts` |
| D1 `PlanStore`: athlete isolation, JSON round trip | `@alchemy.run/test` Worker runtime | `packages/plans/test/` |
| Queue consumer: skips settled plans; dead letter fails a plan | `it.effect` with memory store | `packages/plans/test/` |
| Anthropic chat model mapping | canned `HttpClient` | `packages/coach-anthropic/test/chat-model.test.ts` |
| Chat UI: connect screen, opening turn, block reply, goal card → `RequestPlan`, plan entries, limit, retry | Foldkit scene | `apps/web/test/coach-chat.scene.test.ts` (replaces form scenes) |
| End to end with real Claude | e2e | `apps/web/e2e/coach-chat.e2e.ts` (replaces the form e2e) |

### Config and infra

```diff
 .env.schema
+ CHAT_MAX_MESSAGES=50
+ CHAT_MAX_STEPS=4
+ CHAT_TURN_TIMEOUT_SECONDS=30
  ANTHROPIC_API_KEY            required in dev and on staging

 apps/infra / apps/api/src/rpc-worker.ts
+ plans-d1 (D1), plan-runs + plan-runs-dead (Queues)
+ ANTHROPIC_API_KEY as an Alchemy secret; COACH_* / CHAT_* bindings
- unconfiguredLayer
+ d1PlanStoreLayer, queuePlanRuns, anthropicCoachLayer, anthropicChatModelLayer, both consumers
```

## Patterns to Follow

- **Capability**: `packages/core/src/coaching/coaching.ts` (`requestPlan`): read `CurrentAthlete`, then ports; contract in `packages/core/src/contracts.ts` with `defineContract`, binding name = contract name.
- **Toolkit from capabilities**: `packages/capability/src/to-toolkit.ts`; tests in `packages/capability/test/to-toolkit.test.ts`.
- **Model call and error mapping**: `packages/coach-anthropic/src/anthropic-coach.ts` (`coachFailure` → `CoachUnavailable{phase}`, `timeoutOrElse`); canned `HttpClient` in `packages/coach-anthropic/test/anthropic-coach.test.ts`.
- **D1 adapter**: `packages/suunto/src/d1-vault.ts` and `d1-schema.ts` (Drizzle schema, `Cloudflare.D1.Database`, `run` helper mapping errors).
- **Config service**: `packages/core/src/coaching/coaching-config.ts`, `packages/coach-anthropic/src/coach-config.ts`.
- **Machine run**: `packages/core/src/coaching/local-plan-runs.ts` (`runPlanMachine` with policy from `CoachingConfig`).
- **Foldkit child fold**: `apps/web/src/client/coach/update.ts` (`Update.foldChild` with `read`/`write`/`toParentMessage`/`foldOutMessage`).
- **Command**: `apps/web/src/client/coach/command.ts` (`Command.define`, typed failures to result Messages).
- **Scene test**: `apps/web/test/coach.scene.test.ts` (`given`, `Command.expectHas`, `Command.resolve`).
- **Property and model tests**: `packages/core/test/coaching/plan-rules.test.ts`, `plan-machine.model.test.ts`.
- **Fence messages**: `packages/core/test/fixtures/fence-message.ts`.

## Scope

- In: everything in the PRD, staging deploy, the eval script.
- Out: moving to Effect UI (`@effect/ui`), Foldkit 0.x's successor. As of 2026-11-26 it is a public preview, not on npm (pkg.pr.new snapshots only), has no upgrade guide yet (Effect-TS/ui#259), and has no `DatePicker` (Effect-TS/ui#255), which the chat uses. Foldkit 0.x keeps getting critical fixes until the guide ships. The chat child module (`client/coach/chat/`, with an `OutMessage`) maps to an Effect UI child component with `events`, so it moves with the rest of the page.
- Out: production stage, saved chats, sign-in, Garmin, plan adjustment, rate limiting beyond the per-chat limit.
