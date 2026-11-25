---
date: 2026-11-23
repos:
  - identifier: "suunto-coach"
    sha: 830148acde4486ab91aea6ec93a9cad6c8ce453b
topic: "Coach page goal entry, capability toolkit, and model access"
type: research
tags: [research, web, foldkit, capability, effect-ai, coaching]
status: complete
flow: prd
---

# Research: Coach page goal entry, capability toolkit, and model access

## Research Question

From `02-research-questions-coach-chat.md`:

1. How does the coach page collect a `TrainingGoal` and call `requestPlan`?
2. What do `requestPlan`, `planMachine`, and `checkPlan` do from call to stored plan, and which failures reach the browser?
3. How does `toToolkit` turn capabilities into tools, and which lint rules limit where it runs?
4. How does `coach-anthropic` call Claude, and what does `effect/ai` offer for multi-turn chat with tools?
5. How does a browser Command reach a capability, and does RPC stream?
6. What design system and `@foldkit/ui` components does the page use?
7. How is this tested, and which fences would new work touch?

## Research Methodology

Facts come from reading live code at `830148a` and the installed `effect` `4.1.2`, `@effect/ai-anthropic`, `foldkit` and `@foldkit/ui` `0.170.0` sources. I ran no checks or tests. I had no web access in this pass, so Cloudflare Worker limits are not covered (see Open Questions).

## Summary

The goal form is a plain Foldkit form. Five Model fields (`form`) are edited through three `@foldkit/ui` child components and two native inputs. On submit, `update` decodes the form with `TrainingGoalSchema` and fires one `RequestPlan` Command, which calls `requestPlan` over `RpcClient`. The server stores a `Pending` record and starts `planMachine` in the background. The browser polls `readPlan` every 2 s until the plan is `Ready` or `Failed`.

`checkPlan` runs only inside `planMachine`, after each `Coach.draft`. It retries with the violations fed back to the coach, up to `PLAN_MAX_ATTEMPTS`, and then records `PlanRejected`. Nothing in the browser path can skip it.

`toToolkit` already turns any capability list into an `effect/ai` `Toolkit` plus a handler `Layer`. Its only production caller is the CLI MCP server. `Tool.make` and `Toolkit.make` are banned outside `packages/capability`, so every tool a model can call must be a contract. `LanguageModel.generateText` with a toolkit runs **one** model turn and resolves its tool calls, so a multi-turn agent needs its own loop. `Prompt` is a Schema codec, so a browser can hold the encoded history and send it back.

Claude runs only in dev, through `AnthropicCoachConfig` when `ANTHROPIC_API_KEY` is set. The deployed Worker wires `Coach` to `unconfiguredLayer`, which always fails, and passes no Anthropic key. The RPC projection has no streaming; every capability is one request and one response.

## Detailed Findings

### 1. The goal form is five string fields decoded on submit into one `RequestPlan` Command

```text
<main> view.ts:442
  noticeView, connectionView
  formView  view.ts:290            on submit → Message.SubmittedGoal
    Goal            Listbox    (GoalPicker, model.goalPicker)
    First week      DatePicker (model.startsOnPicker, minDate = today)
    Weeks           <input type=number min=1 max=24>
    Days per week   RadioGroup (DaysPicker, chips "2".."7")
    Notes           <textarea>
    [Create plan]   disabled while Submitting or not Connected
    role=alert      Submission.Refused message
  plansView        list of PlanRecord + selected plan's weeks
  disconnectDialogView
```

- Model: `form: GoalForm`, five `Schema.String` fields, defaults to half marathon, 8 weeks, 4 days, starting today (`apps/web/src/client/coach/model.ts:37-43`, `:90-96`). `submission` is `Idle | Submitting | Refused{message}` (`:54-58`).
- Child components feed the form through `Update.foldChild` lenses. Their `OutMessage.Selected` and `SelectedDate` write into `form` (`apps/web/src/client/coach/update.ts:58-114`).
- Submit path (`update.ts:136-143`, `:203-218`):

```text
SubmittedGoal
  goalFromForm(form) = decodeUnknownOption(TrainingGoalSchema)(numbers from strings)
  none  → Submission.Refused("Check the goal: 1 to 24 weeks, 2 to 7 days…")
  some  → commands [RequestPlan({ goal })], Submission.Submitting
RequestPlan (command.ts:29-43)
  client.requestPlan(goal)
    ok                          → RequestedPlan{record}
    PlanStoreUnavailable,
    SuuntoNotConnected          → RefusedPlan{message}
    anything else               → RefusedPlan("did not reach the coach…")
RequestedPlan → upsert, select, PollPlan if Pending (2 s sleep → readPlan)
```

- `TrainingGoalSchema` (`packages/core/src/coaching/training.ts:68-74`): `event` ∈ `5k | 10k | half-marathon | marathon | trail-race | general-fitness`; `startsOn` ISO date; `weeks` 1–24; `daysPerWeek` 2–7; `notes` ≤ 1000 chars.

### 2. `requestPlan` stores a pending record and returns at once; `planMachine` gates every draft with `checkPlan`

```mermaid
sequenceDiagram
    participant B as Browser
    participant RP as requestPlan
    participant PR as PlanRuns
    participant M as planMachine
    B->>RP: TrainingGoal
    RP->>RP: CurrentAthlete, history.connected? else SuuntoNotConnected
    RP->>PR: PlanStore.create → start(record)
    RP-->>B: PlanRecord (Pending)
    PR->>M: fetchingHistory → drafting
    loop up to maxAttempts
      M->>M: Coach.draft({goal, history, baselineMinutes, rampRatio, rejected})
      M->>M: checkPlan(draft, goal, history, policy)
    end
    M->>M: saving (Ready) or recordingFailure (Failed)
    B->>B: poll readPlan every 2 s
```

- Handler: `packages/core/src/coaching/coaching.ts:19-33`. Contract: `packages/core/src/contracts.ts:75-82`. Input is `TrainingGoalSchema`, output `PlanRecordSchema`, failures `SuuntoNotConnected | PlanStoreUnavailable`, annotation `openWorld: true`, no approval.
- Machine: `packages/core/src/coaching/plan-machine.ts:139-282`. The `drafting.onDone` branch runs `checkPlan` (`:184-214`): no violations → `saving`; violations with attempts left → re-enter `drafting` with `rejected`; otherwise `PlanRejected{violations}`. A coach error becomes `CoachUnavailable`. A history error becomes `SuuntoNotConnected` or `TrainingHistoryUnavailable`.
- `checkPlan` (`packages/core/src/coaching/plan-rules.ts:75-127`) checks `WrongWeekCount`, `WeeksOutOfOrder`, `TooManyTrainingDays`, and `RampTooSteep` against a baseline from history. Policy comes from `CoachingConfig` (`coaching-config.ts`): `PLAN_BASELINE_WEEKS` 4, `PLAN_BASELINE_FLOOR_MINUTES` 90, `PLAN_RAMP_RATIO` 0.1, `PLAN_MAX_ATTEMPTS` 3.
- The browser sees two kinds of failure. Call failures come from the contract (`SuuntoNotConnected`, `PlanStoreUnavailable`). Run failures arrive later as `PlanRecord.status = Failed{reason}` with a `PlanFailureReason` (`plan-record.ts:11-16`), shown in `plansView`.
- `coachingCapabilities` = `requestPlan, readPlan, listPlans, suuntoStatus` (`coaching.ts:65-70`); `coachingContracts` mirrors them (`contracts.ts:149-154`).

#### Testing Patterns

- `packages/core/test/coaching/coaching.test.ts`: `it.effect` seams. It covers refusal until Suunto connects, one run per request, and athlete isolation.
- `plan-machine.model.test.ts:160`: `it.effect.prop` model test of the machine.
- `plan-rules.test.ts`: `it.prop` properties for each rule.
- Fixtures: `packages/core/test/coaching/fixtures.ts`.

### 3. `toToolkit` already projects capabilities as `effect/ai` tools; no other code may build a tool

- `toToolkit(capabilities)` returns `{ toolkit, layer }` (`packages/capability/src/to-toolkit.ts:96-146`).
  - Each tool takes the contract's name and description, `parameters: input`, `success: output`, `failure`, and `needsApproval` (`:18-37`). It also carries `Readonly`, `Destructive`, `Idempotent`, and `OpenWorld` annotations (`:89-93`).
  - Contracts with no input fields become `Tool.dynamic` with an empty-object JSON schema (`:65-75`).
  - `layer` reads `Effect.context<RequirementsOf<Caps>>()` once and provides it to every handler (`:104-143`). So `CurrentAthlete`, `PlanStore`, and the other services come from whoever builds the layer. Handlers go through `implement`, so `CallWatch` and the `Approval` gate still run (`implement.ts:32-46`).
- Callers: `apps/cli/src/surfaces.ts:26` and `:69-73` (MCP server via `McpServer.toolkit`), and the devtools tests. The web app and API do not use it.
- Fences:

| Rule | Effect on a toolkit |
| --- | --- |
| `no-hand-rolled-surface` (`scripts/oxlint-plugin-boundaries.ts:1178-1197`, `:1267`) | `Tool.make`, `Toolkit.make`, `Rpc.make`, `RpcGroup.make`, `HttpApi*` fail lint outside `packages/capability`. |
| `no-browser-server-imports` (`:52-56`, `:1008`) | `features/**` and `client/**` may import only `@rat-stack/core/contracts`, `@rat-stack/capability/rpc-group`, `@rat-stack/devtools/contracts`. A browser module cannot hold a toolkit or handler. |
| `no-core-adapters` (`:930-971`) | `packages/core` may import only `effect`, `xstate`, `@xstate/effect`, `core`, and `capability`. It cannot import HTTP or provider modules such as `@effect/ai-anthropic`. |

#### Testing Patterns

`packages/capability/test/to-toolkit.test.ts` drives a toolkit through `McpServer.toolkit`. It covers listing with annotations, empty input, checked input, requirements, declared failure as a tool error, and approval denial as a typed tool error.

### 4. `generateText` runs one model turn and resolves its tool calls; the caller owns the loop

Library facts from `packages/core/node_modules/effect/src/ai/`:

- `GenerateTextOptions` (`LanguageModel.ts:269-331`): `prompt`, `toolkit`, `toolChoice` (`auto | required | none | {tool} | {oneOf, mode}`), `concurrency`, `disableToolCallResolution`, `toolCallValidation`.
- One call sends the prompt, gets one response, and runs the handlers for its tool calls (`:1100-1250`). The response exposes `text`, `toolCalls`, `toolResults`, `finishReason` (`"tool-calls"` when the model wants more), and `usage` (`:423-478`). I found no `maxSteps` or loop in `LanguageModel.ts`.
- With `disableToolCallResolution: true`, tool calls come back unrun. The caller can render them or answer them later.
- `needsApproval` tools produce `tool-approval-request` parts. A later `tool-approval-response` part runs or denies them (`Prompt.ts:901-1124`, `LanguageModel.ts:1225-1250`).
- `Prompt` and `Message` are Schema codecs (`Prompt.ts:1949`, `:2013`). `Prompt.fromResponseParts` (`:2240`) turns a response into history. `Prompt.concat` and `setSystem` build the next prompt.
- `Chat` (`Chat.ts`) wraps a `Ref<Prompt>`. `generateText` appends the new prompt and the response to the history (`:446-460`), one turn per call, with no loop. It offers `export`/`exportJson`, `fromPrompt`, `fromExport`/`fromJson`, and `makePersisted` over a store.
- `streamText` exists on `LanguageModel` and `Chat`.

The existing coach call (`packages/coach-anthropic/src/anthropic-coach.ts:32-78`):

```text
anthropicCoachLayer : Layer<Coach, never, AnthropicCoachConfig | HttpClient>
  AnthropicClient.make({ apiKey })
  AnthropicLanguageModel.make({ model: COACH_MODEL, config: { max_tokens: COACH_MAX_TOKENS } })
  draft = LanguageModel.generateObject({ objectName: "training_plan", schema: PlanDraftSchema,
            prompt: [system COACH_SYSTEM, user coachPrompt(request)] })
          mapError coachFailure → CoachUnavailable{phase: request | status | decode}
          timeoutOrElse COACH_TIMEOUT_SECONDS → CoachUnavailable{phase: request}
```

- Config defaults (`coach-config.ts`): model `claude-sonnet-5-5`, 16 000 tokens, 120 s.
- `AnthropicLanguageModel` maps `toolChoice` to `tool_choice`, with `disableParallelToolCalls` → `disable_parallel_tool_use` (`AnthropicLanguageModel.ts:772`, `:1471`, `:1678`).
- Tests (`packages/coach-anthropic/test/anthropic-coach.test.ts`) fake `HttpClient` with canned Anthropic responses and use `TestClock` for the timeout. `prompt.test.ts` is an `it.prop` over the prompt builder.

### 5. The browser reaches capabilities through one non-streaming RPC endpoint; only dev has a real coach

```mermaid
flowchart LR
    C[Command] --> RC[CoachClient: RpcClient over toRpcGroup coachingContracts]
    RC -->|POST /rpc JSON| W[Website Worker entry.server.ts]
    W -->|BACKEND binding| API[RpcBackend handleBackend]
    API -->|sc_athlete cookie → CurrentAthlete| RPC[toRpc coachingCapabilities]
    RC -.dev.-> DEV[src/dev/backend.ts in-process]
```

- Client: `apps/web/src/client/coach/coach-client.ts:7-19`, `RpcClient.layerProtocolHttp({ url: "/rpc" })` with JSON serialization.
- Prod: the Website forwards `/rpc` and `/suunto/*` to the `BACKEND` service binding (`apps/web/src/website.ts`, `entry.server.ts:19-22`, `server/website-bindings.ts:54`). `handleBackend` mints or reads the HttpOnly `sc_athlete` cookie, adds `CurrentAthlete` to the services, and serves `toRpc(coachingCapabilities)` (`apps/api/src/backend.ts:39-63`, `:168-180`, `:211-260`).
- The Worker composes `suuntoLayer` with `unconfiguredLayer` (`apps/api/src/rpc-worker.ts:21-26`). `unconfiguredLayer` fails `Coach.draft` and every `PlanStore` call, and makes `PlanRuns.start` a no-op (`apps/api/src/unconfigured.ts:12-34`). No `ANTHROPIC_*` or `COACH_*` value reaches `apps/infra` or `apps/api`.
- Dev: `apps/web/src/dev/backend.ts` serves the same capabilities in process. It has a fixed `dev-athlete` (`:24-27`), uses the Anthropic coach when `ANTHROPIC_API_KEY` is set and `devCoachLayer` otherwise (`:29-41`), plus the memory plan store, snapshot-backed history, and `localPlanRunsLayer`.
- Streaming: nothing in `to-rpc.ts`, `to-rpc-group.ts`, or `contract.ts` mentions streams. Every capability is one request and one response.

### 6. The page uses shadcn neutral tokens, a pink focus ring, and four `@foldkit/ui` components

Tokens (`apps/web/src/client/coach.css`):

| Token | Value |
| --- | --- |
| `--background` / `--card` / `--popover` | `oklch(1 0 0)` |
| `--foreground` | `oklch(0.145 0 0)` |
| `--primary` / `--primary-foreground` | `oklch(0.205 0 0)` / `oklch(0.985 0 0)` |
| `--muted`, `--accent`, `--secondary` | `oklch(0.97 0 0)` |
| `--muted-foreground` | `oklch(0.556 0 0)` |
| `--border`, `--input` | `oklch(0.922 0 0)` |
| `--destructive` | `oklch(0.577 0.245 27.325)` |
| `--ring` | `#ff1493` (only pink) |
| `--success` / `--warning` | emerald-50/900, amber-50/900 |
| `--radius` | `0.625rem` (sm 0.6×, md 0.8×, lg 1×, xl 1.4×) |

Class strings live in `apps/web/src/features/coach/styles.ts`:

- `page`: `max-w-2xl px-4 my-8`.
- `heading`: `text-3xl font-semibold`.
- `banner.{neutral,ok,warn}`: `rounded-lg px-4 py-3 text-sm`.
- `control` and `trigger`: `rounded-md border-input shadow-xs`, with focus ring `ring-[3px] ring-ring/50`.
- `button.{primary,secondary,danger}`.
- `chip.{idle,selected}`: 40 px squares.
- `planButton`, `popoverPanel`, `listItems`, `listItem`, `panel` (dialog).
- No dark mode. No dark tokens exist, so dark mode would be new work.

Components in use: `Listbox` (goal), `DatePicker` (start date), `RadioGroup` (days), `Dialog` (disconnect). Each is a child Model with `Got…Message` wrapping and `Update.foldChild` (`update.ts:25-114`). Other `@foldkit/ui` `0.170.0` exports: `button`, `calendar`, `checkbox`, `combobox`, `fieldset`, `input`, `textarea`, `select`, `slider`, `switch`, `tabs`, `menu`, `popover`, `disclosure`, `toast`, `tooltip`, `meter`, `progress`, `virtualList`, and others (`apps/web/node_modules/@foldkit/ui/dist/`).

Foldkit patterns that bear on a chat view:

- `Command.define` with `args`, `execute`, and `messages` runs async work and returns a Message (`command.ts`).
- Commands can be interrupted (`examples/interrupting-commands/src/main.ts:93-96`).
- `ManagedResource` and `Subscription` handle long-lived sources.
- `examples/websocket-chat/src/main.ts` (628 lines) is a full chat: message list Model, input field, send Command, scene and story tests. All paths are under `.agent_sources/github.com/foldkit/foldkit/`.

### 7. Scene tests drive `update` and `view` together; one bundle test and two e2e tests guard the page

- `apps/web/test/coach.scene.test.ts` uses `foldkit/scene`: `given(model)`, `submit`/`type`/`click`, `Command.expectHas(RequestPlan({ goal }))`, `Command.resolve(...)`, and `expect(role(...))`. Six tests cover connect prompt, sign-in notice, disconnect dialog, form request with polling, an out-of-range refusal, and the rejected-plan explanation. The form tests depend on `role("form")`, `label("Weeks")`, and the "Create plan" button.
- `apps/web/e2e/suunto-connection.e2e.ts` (runner `e2e` `0.24.0`, config `apps/web/e2e.config.ts`) runs real vite dev. One test covers connect then disconnect. The other picks the goal, date, and days with the form controls.
- `apps/web/test/production-bundle.test.ts:16` fails if the dev backend, fakes, or dev athlete ship in the build.
- Fences a new piece would meet:
  - `defineContract` naming (`rat-stack-patterns/contract-binding-matches-name`).
  - No module-level `let`.
  - `no-comments`.
  - Fence-message grammar for errors (`packages/core/test/fixtures/fence-message.ts`).
  - Dev fakes only under `apps/web/src/dev/`.
  - Effect tests through `@effect/vitest` only.
  - Property and model tests preferred over examples (AGENTS.md).

## Code References

Key files; not exhaustive.

- **Coach UI**: `apps/web/src/client/coach/{model,message,update,command,controls,coach-client}.ts`, `apps/web/src/features/coach/{view,styles,calendar,copy}.ts`, `apps/web/src/client/coach.css`
- **Domain**: `packages/core/src/contracts.ts`, `packages/core/src/coaching/{coaching,training,plan-machine,plan-rules,plan-record,coach,coaching-config}.ts`
- **Projections**: `packages/capability/src/{to-toolkit,implement,approval,to-rpc,to-rpc-group}.ts`
- **Model adapter**: `packages/coach-anthropic/src/{anthropic-coach,coach-config,prompt}.ts`
- **Server wiring**: `apps/api/src/{backend,rpc-worker,unconfigured}.ts`, `apps/web/src/{website,entry.server}.ts`, `apps/web/src/dev/{backend,fakes}.ts`
- **Library**: `packages/core/node_modules/effect/src/ai/{LanguageModel,Chat,Prompt,Response,Tool,Toolkit}.ts`, `packages/coach-anthropic/node_modules/@effect/ai-anthropic/src/AnthropicLanguageModel.ts`
- **Tests**: `apps/web/test/coach.scene.test.ts`, `apps/web/e2e/suunto-connection.e2e.ts`, `packages/core/test/coaching/*`, `packages/capability/test/to-toolkit.test.ts`, `packages/coach-anthropic/test/*`
- **Fences**: `scripts/oxlint-plugin-boundaries.ts`, `scripts/oxlint-plugin-patterns.ts`

## Architecture Documentation

- Data flows in one direction:

```text
feature view → Message → update → named Command → RpcClient(toRpcGroup(contracts))
  → /rpc → toRpc(capabilities) → implement handler → ports
```

- Every surface (CLI, HTTP, MCP, RPC, code mode, toolkit) is a projection of the same `implement`ed capabilities. No handler exists outside a capability.
- Core owns ports (`Coach`, `PlanStore`, `PlanRuns`, `TrainingHistory`, `CurrentAthlete`). Adapters (`coach-anthropic`, `suunto`) implement them. Apps compose them: `apps/web/src/dev/backend.ts` in dev, `apps/api/src/rpc-worker.ts` in the Worker.
- Lifecycles with retries are XState machines under `createEffectActor`. `planMachine` is the only one in coaching, and it owns the `checkPlan` gate.
- Browser state is a Foldkit Model. Remote calls return result Messages, and child UI components fold back through `Update.foldChild`.

## Open Questions

- **Worker limits**: CPU time, wall time, and response size for one `/rpc` call through the `BACKEND` service binding. I had no web access and did not verify them. They matter if one call spans several model turns.
- **Prod coach and plan store**: the Worker still uses `unconfiguredLayer` for `Coach`, `PlanStore`, and `PlanRuns`. Today a deployed `requestPlan` fails with `PlanStoreUnavailable`. I found no work in the repo that wires them.
- **Subagent reports**: the two research subagents (`research-effect-ai`, `research-foldkit-ui`) had not reported when this was written. I covered their questions directly. If their reports add facts, I will fold them in here.
