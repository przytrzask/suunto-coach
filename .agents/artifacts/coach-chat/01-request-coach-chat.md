---
type: request
repos:
  - identifier: suunto-coach
    sha: 830148acde4486ab91aea6ec93a9cad6c8ce453b
---

# Original Request: Coach chat replaces the goal form

Replace the goal form on the coach page with an agent chat that:

- gathers the training goal through conversation;
- renders typed option blocks: choices, date and number pickers, and a goal summary card with a **Create plan** button;
- ends in the existing `requestPlan` capability.

Constraints from the user:

- The agent acts only through capabilities, projected with `packages/capability` `to-toolkit`.
- `checkPlan` stays the gate.
- The conversation lives in the browser (v1).

Out of scope: storing chats, Sign in with Suunto.

Flow: PRD, then TDD, then outline, then implement.

## Source Pointers

- `packages/capability/src/to-toolkit.ts`
- `requestPlan` capability: `packages/core/src/coaching/`
- `checkPlan`: `packages/core/src/coaching/plan-rules.ts`
- Coach page: `apps/web/src/features/coach/`, `apps/web/src/client/coach/`
