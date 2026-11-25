---
type: research-questions
repos:
  - identifier: suunto-coach
    sha: 830148acde4486ab91aea6ec93a9cad6c8ce453b
flow: prd
---

# Research Questions: Coach page goal entry, capability toolkit, and model access

## Key Context Pointers

- Coach page: `apps/web/src/features/coach/` (`view.ts`, `calendar.ts`, `copy.ts`, `styles.ts`), `apps/web/src/client/coach/` (`model.ts`, `message.ts`, `update.ts`, `command.ts`, `controls.ts`, `coach-client.ts`), `apps/web/src/client/coach.css`
- Capabilities and contracts: `packages/core/src/contracts.ts`, `packages/core/src/coaching/coaching.ts`, `training.ts`, `plan-rules.ts`, `plan-machine.ts`
- Projections: `packages/capability/src/to-toolkit.ts`, `toolkit.ts`, `to-rpc.ts`, `to-rpc-group.ts`, `to-code-mode.ts`; tests in `packages/capability/test/to-toolkit.test.ts`; caller in `apps/cli/src/surfaces.ts`
- Model adapter: `packages/coach-anthropic/src/` (`anthropic-coach.ts`, `prompt.ts`, `coach-config.ts`); env in `.env.schema` (`ANTHROPIC_API_KEY`, `COACH_MODEL`, `COACH_MAX_TOKENS`, `COACH_TIMEOUT_SECONDS`)
- Server wiring: `apps/api/src/backend.ts`, `apps/web/src/dev/backend.ts`, `apps/web/src/dev/fakes.ts`, `apps/web/src/server/rpc.ts`, `apps/infra/alchemy.run.ts`
- Tests: `apps/web/test/coach.scene.test.ts`, `apps/web/test/production-bundle.test.ts`, `apps/web/e2e/suunto-connection.e2e.ts`, `packages/core/test/coaching/`
- Library sources: `effect/ai` (`Tool`, `Toolkit`, `LanguageModel`, `Chat`) in the installed `effect` `4.1.2` and `.agent_sources/github.com/Effect-TS/effect/`; `@effect/ai-anthropic`; Foldkit and `@foldkit/ui` `0.170.0` in `.agent_sources/`

## Questions

1. **Goal form today.** How does the coach page collect a `TrainingGoal` (`TrainingGoalSchema` in `packages/core/src/coaching/training.ts`) and turn it into a `requestPlan` call? Trace Model fields, Messages, `update`, and Commands from first render to plan display, including validation, pending, and failure states, and the `@foldkit/ui` pickers added in `830148a`.

2. **`requestPlan` and the gate.** What does `requestPlan` take and return, and how do `plan-machine.ts`, `PlanRuns`, `Coach`, and `checkPlan` interact from call to stored plan? Which failures reach the browser (`PlanRejected`, `CoachUnavailable`, `TrainingHistoryUnavailable`, `SuuntoNotConnected`, …), and how are rejected rules fed back to the coach?

3. **Capabilities as tools.** How does `toToolkit` turn capabilities into an `effect/ai` `Toolkit` and handlers: tool names, input/output schemas, annotations (`readOnly`, `destructive`, approval), empty-input tools, and how handler requirements such as `CurrentAthlete` are provided? Who calls it today (`apps/cli/src/surfaces.ts`, devtools), and do any boundary lint rules (`no-hand-rolled-surface`, `no-browser-server-imports`, `no-core-adapters`) limit where a toolkit can be built or run?

4. **Model access.** How does `packages/coach-anthropic` call Claude today (`LanguageModel.generateObject`, client layer, model id, timeout, error mapping to `CoachUnavailable`)? What do `effect/ai` `4.1.2` and `@effect/ai-anthropic` offer for multi-turn conversations with tool calls: `LanguageModel.generateText` with a toolkit, `Chat`, prompt/history types, streaming, tool-call resolution, and structured output alongside tools?

5. **Browser-to-server path.** How does a browser Command reach a capability today (`RpcClient` over `toRpcGroup`, `apps/web/src/server/rpc.ts`, the API Worker's `/rpc`), and how are `CurrentAthlete`, cookies, and dev fakes provided in dev and in the Worker? Does the RPC projection support streaming responses, and what size or time limits apply to one call in the Worker?

6. **Design system.** What components, Tailwind classes, colors and hex values, typography, spacing, borders, radii, and shadows does the coach page use (`styles.ts`, `coach.css`, the shadcn neutral tokens from `ea0ee6e`)? Which `@foldkit/ui` components (pickers, dialog, listbox, radio group, buttons) are already in use or available, and how does the view render dates and numbers?

7. **Tests and fences.** How do `coach.scene.test.ts`, the e2e config, and `production-bundle.test.ts` exercise the coach page, and which patterns (Foldkit scene tests, `it.prop`, model tests, fake `Coach`) exist for testing `update` and capabilities? Which lint rules or tests would a new contract, a new adapter use, or new dev fakes touch?
