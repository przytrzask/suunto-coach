# Architecture decisions

One file per decision that still holds. A superseded decision is rewritten in place or deleted; git keeps its history.

| ADR | Decision |
| --- | --- |
| [0001](./0001-coach-chat-turn-loop.md) | The server runs each chat turn over a typed transcript the browser holds |
| [0002](./0002-phased-plans.md) | Goals are free-form; plans are phases plus up to 4 detailed weeks |
| [0003](./0003-plan-runs-on-a-queue.md) | Plan drafting runs on a Cloudflare Queue with a dead-letter consumer |
| [0004](./0004-plans-own-d1.md) | Plans live in their own D1 database in `@rat-stack/plans` |
| [0005](./0005-topic-rule-eval-gate.md) | The coach's topic rule is a prompt, capabilities, and an eval gate |
