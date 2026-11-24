# 0005: The coach's topic rule is a prompt, capabilities, and an eval gate

Accepted 2026-11-24.

## Decision

- The system prompt (`COACH_CHAT_SYSTEM`) keeps the coach on training and marks every redirect with `kind: "redirect"`. The coach replies in the athlete's language; fixed UI strings stay English.
- The coach acts only through read-only capabilities, so off-topic talk cannot do anything.
- `pnpm eval:coach` runs about 40 cases through the real `runTurn` on Claude: exact checks on `kind` and language, and a `claude-haiku-5-5` judge only for fuzzy cases. It exits 1 below 95% and must pass before a staging deploy.
- The eval stays out of `test`, `check`, lefthook, and CI.

## Rejected

- A runtime classifier from day one: a second model call and false refusals before the eval shows leaks.
- Nightly CI eval: it needs the secret, costs money, and its result goes unread before deploys.
- Evalite or Promptfoo: a new dependency for promise-based eval files.

## Consequences

Model variance moves the score by a few cases between runs. Write judge criteria as "fail only if …". A runtime classifier is added only when the eval shows real leaks.
