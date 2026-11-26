---
type: design-prd
repos:
  - identifier: "suunto-coach"
    sha: eacf1d2cb9303f164ad02220ceb8d1868c804528
flow: "PRD then TDD, then outline and implement"
status: approved
---

# Coach chat replaces the goal form

## Problem to Solve

To get a plan today, an athlete fills a five-field form: goal event, first week, weeks, days per week, and notes. The form asks for numbers without context. It doesn't show what is realistic given recent Suunto training, and it can't ask a follow-up such as "how many days can you actually train?" when the notes say "busy weeks". The goal list covers running only.

Athletes want to say their goal in their own words and be guided to a goal the coach can plan for, with suggestions drawn from their history. They still confirm the exact goal before a plan is drafted.

A chat also fits where the product is heading: later features, such as adjusting a plan, become new things to say to the coach rather than new forms.

## Success

- On staging, the chat ends with a plan that passes `checkPlan` and is stored for the athlete, who finds it under **Your plans** later.
- An off-topic eval set shows the coach redirecting non-training requests. A miss rate high enough to matter triggers adding a runtime classifier.

## Proposed Solution

A chat with the coach replaces the form on the coach page, above **Your plans**. Until Suunto is connected, a connect screen takes its place. Once connected, the coach opens with a summary of recent training and an open question. The athlete types freely, in any language, or taps option blocks the coach adds when they help: choices, a date picker, a number stepper. The chat ends with a goal card. **Create plan** on the card calls `requestPlan`, and the chat follows the plan until it is ready or rejected. Goals cover any sport. Plans have phases plus four detailed weeks.

![Coach chat mockup](./mockup-coach-chat.png)

Mockup: [mockup-coach-chat.html](./mockup-coach-chat.html)

## Solution Details

### The chat appears only after Suunto is connected

Plans need measured training history, so there is no chat until a watch account is connected. Before that, the page shows a connect screen: why the coach needs recent training, and **Connect Suunto**. When the athlete returns connected, the connect screen gives way to the chat with a short transition, and the coach's opening message arrives. `checkPlan`'s baseline keeps coming from that history. A Garmin button joins Suunto once a Garmin link exists.

### The coach opens with recent training and an open question

The coach speaks first. It sums up the last 4 weeks of Suunto training and asks what the athlete wants to work toward. No fixed list of goals is offered, so "Ironman next summer", "faster 10 km", and "just get fitter" are all good answers.

### The coach adds option blocks only when they help

Each turn, the coach decides whether its message carries an option block:

| Block          | When                     | Example                     |
| -------------- | ------------------------ | --------------------------- |
| Choices        | A pick from a short list | 70.3 · Full Ironman         |
| Date picker    | An exact date            | First week: Mon, 4 Jan 2027 |
| Number stepper | An exact count           | Days per week: − 5 +        |
| Goal card      | The goal is complete     | see below                   |

Open questions get plain text. The athlete can always type instead of tapping. A tapped option is posted as the athlete's reply.

### Goals are free-form and cover any sport

| Field                       | Example                                 |
| --------------------------- | --------------------------------------- |
| Title, written by the coach | Ironman Frankfurt, 5 Jul 2027           |
| Sports                      | swim, ride, run                         |
| Race date (optional)        | 2027-07-05                              |
| First week                  | Mon, 4 Jan 2027                         |
| Weeks                       | 1 to 52                                 |
| Days per week               | 2 to 7                                  |
| Notes                       | Busy work weeks; long ride on Saturdays |

The title is what the athlete sees in **Your plans**. `checkPlan`'s rules (week count, days per week, weekly ramp) don't depend on the sport, so they gate every goal the same way.

### Only the athlete creates a plan

The goal card is the only way to a plan. The coach proposes; `requestPlan` runs only when the athlete taps **Create plan**. **Change something** moves focus to the composer, the athlete says what to change, and the coach posts a new card. Older cards' **Create plan** turns inactive.

### The chat follows the plan from request to result

```text
[Create plan]
  Coach: Drafting your plan…
  ready       → Coach: phases + week 1 summary, [View plan]; plan also in Your plans
  rejected    → Coach: why, in plain words ("week 3 jumped too fast for your recent load"),
                and an offer to change the goal (fewer days, more weeks)
  unavailable → Coach: what failed, [Try again]
```

The waiting state is plain text. An animation can come later.

### Create plan reuses today's pipeline and stores the plan

**Create plan** means what `requestPlan` already does, fed by the new goal:

```text
goal card → requestPlan → Pending plan stored for the athlete
  planMachine: fetch Suunto history → Claude drafts → checkPlan
     violations → Claude redrafts with them (up to PLAN_MAX_ATTEMPTS)
  → Ready (stored)  or  Failed{reason} (stored)
```

What changes is the plan's shape (phases plus 4 detailed weeks) and how it is shown. **View plan** selects the plan under **Your plans**, which shows the coach's rationale, the phases, then weeks 1–4 as today. A richer plan experience (calendar, adjusting, watch export) is a later PRD.

### Plans have phases and four detailed weeks

```text
Ironman Frankfurt, 5 Jul 2027 · 26 weeks
  Phases  Base 1–8 · Build 9–18 · Peak 19–24 · Taper 25–26
          each with a focus and target weekly hours
  Weeks   1–4 in full detail: day, sport, kind, minutes, description
```

Training rarely goes to plan, so the plan is a living document. Later features adjust it and detail the next block. A goal of 4 weeks or fewer is detailed in full.

### The coach talks only about training, in the athlete's language

The coach answers questions about training, the goal, and the athlete's history. Anything else gets a short redirect, "I can only help with your training goal", and the redirect is marked so the eval can count it. The coach replies in the athlete's language; chips, buttons, and the goal card stay in English.

Enforcement in v1:

```text
system prompt   training only, redirect otherwise
capabilities    the coach can act only through capabilities; off-topic talk can't do anything
eval set        off-topic, jailbreak, and Polish prompts; exact checks on marked redirects,
                an LLM judge only for fuzzy free-text cases
```

A runtime classifier waits until the eval shows leaks.

### A chat has limits

- 50 athlete messages per chat. Then the coach offers **New chat**, or **Create plan** from the current card.
- A reply that times out shows "I didn't answer in time" with **Try again**.
- The chat lives only in the open page. A reload starts a fresh chat; stored plans stay.

## Alternative Solutions Considered

- **More items in the fixed event list** (triathlon distances, gran fondo). Anything off the list would be forced into "general fitness".
- **Running only.** Athletes train for more than running.
- **Every week in full detail.** Slow and fragile for 52 weeks, and far weeks are guesses that get adjusted anyway.
- **Chat without Suunto, baseline from what the athlete says.** `checkPlan`'s ramp rule would rest on unmeasured numbers.
- **Hand off to Your plans after Create plan.** A rejection would leave the athlete to start over by hand.
- **Runtime classifier from day one.** A second model call and false refusals before we know it's needed.

## Scope

- Out: signing in. Email magic link gets its own PRD; the anonymous `sc_athlete` cookie identifies the athlete until then.
- Out: keeping chats across reloads or devices. A later local-first version can keep and sync them.
- Out: connecting Garmin.
- Out: adjusting a plan or detailing its next block.
- Out: sending plans to a watch.
- Out: animation while drafting.
- Out: production. v1 ships to the deployed staging stage (Alchemy stage `prod`, which serves as staging today) with a real `Coach` and `PlanStore` in the Worker. A real production stage comes later.

## Deferred to TDD

- Goal schema change: from `event` enum and 24-week cap to title, sports, optional race date, 52 weeks. Migration of stored plans.
- Plan schema with phases plus detailed weeks, and how `checkPlan` treats phases (ramp across phase targets).
- Where the agent loop runs, given that `generateText` runs one turn and RPC doesn't stream. New capabilities for the chat turn and the history summary, and how the browser holds the encoded `Prompt`.
- The coach's structured reply: text, block kind, redirect marker.
- How the 30-message limit and per-reply timeout are enforced server-side, not only in the browser.
- Eval set format, where it runs, and the judge model.
- Wiring a real `Coach` (Anthropic key as an Alchemy secret) and the D1 `PlanStore` and `PlanRuns` into the staging Worker, replacing `unconfiguredLayer`. Background drafting must outlive the request in a Worker.
- How the connect-to-chat transition is built.
