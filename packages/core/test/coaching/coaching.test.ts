import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Ref, Schema, Stream } from "effect";
import { LanguageModel } from "effect/ai";
import type { Prompt } from "effect/ai";
import * as SecureRandom from "effect/crypto/SecureRandom";

import { CoachChatConfig } from "../../src/coaching/chat-config.js";
import { coachTurn } from "../../src/coaching/chat-turn.js";
import {
  listPlans,
  readPlan,
  requestPlan,
  suuntoStatus,
  trainingSummary,
} from "../../src/coaching/coaching.js";
import { memoryPlanStoreLayer } from "../../src/coaching/memory-plan-store.js";
import type { PlanJob } from "../../src/coaching/plan-job.js";
import { PlanJobSchema } from "../../src/coaching/plan-job.js";
import { identifyDraft } from "../../src/coaching/plan-machine.js";
import { PlanStatusSchema } from "../../src/coaching/plan-record.js";
import {
  CurrentAthlete,
  PlanRuns,
  PlanStore,
  TrainingHistory,
} from "../../src/coaching/ports.js";
import type { PlanDraft, TrainingGoal } from "../../src/coaching/training.js";
import { AthleteIdSchema } from "../../src/coaching/training.js";
import { easySteps } from "./fixtures.js";

const athlete = Schema.decodeSync(AthleteIdSchema);

const goal: TrainingGoal = {
  daysPerWeek: 4,
  notes: "Knee niggle last spring",
  sports: ["run"],
  startsOn: "2026-11-09",
  title: "Half marathon",
  weeks: 10,
};

const oneWeekDraft: PlanDraft = {
  phases: [
    {
      focus: "Aerobic base",
      fromWeek: 1,
      name: "Base",
      toWeek: 10,
      weeklyMinutes: { high: 200, low: 120 },
    },
  ],
  rationale: "Build from your recent running.",
  weeks: [
    {
      focus: "Easy volume",
      sessions: [
        {
          day: 2,
          description: "Easy 40 min",
          durationMinutes: 40,
          kind: "easy",
          sport: "run",
          steps: easySteps(40),
          title: "Easy run",
        },
      ],
      week: 1,
    },
  ],
};

const historyFor = (connected: boolean) =>
  Layer.succeed(
    TrainingHistory,
    TrainingHistory.of({
      connected: () => Effect.succeed(connected),
      recent: (owner, window) =>
        Effect.succeed({
          from: window.from,
          to: window.to,
          workouts:
            owner === athlete("a")
              ? [
                  {
                    durationSeconds: 45 * 60,
                    sport: "run" as const,
                    startedOn: window.from,
                  },
                ]
              : [],
        }),
    })
  );

const usage = { inputTokens: {}, outputTokens: {} };

const chatLayer = (prompts: Ref.Ref<readonly Prompt.Prompt[]>) =>
  Layer.mergeAll(
    CoachChatConfig.configLayer({
      maxMessages: 50,
      maxSteps: 4,
      turnTimeoutSeconds: 30,
    }),
    Layer.effect(
      LanguageModel.LanguageModel,
      LanguageModel.make({
        generateText: (options) =>
          Ref.updateAndGet(prompts, (all) => [...all, options.prompt]).pipe(
            Effect.map((all) => {
              if (options.responseFormat.type === "json") {
                return [
                  {
                    text: JSON.stringify({ kind: "answer", text: "One plan." }),
                    type: "text" as const,
                  },
                  { reason: "stop" as const, type: "finish" as const, usage },
                ];
              }

              return all.length === 1
                ? [
                    {
                      id: "call-1",
                      name: "listPlans",
                      params: {},
                      type: "tool-call" as const,
                    },
                    {
                      reason: "tool-calls" as const,
                      type: "finish" as const,
                      usage,
                    },
                  ]
                : [{ reason: "stop" as const, type: "finish" as const, usage }];
            })
          ),
        streamText: () => Stream.die("the turn loop never streams"),
      })
    )
  );

const harness = Effect.fn("harness")(function* harness(connected: boolean) {
  const started = yield* Ref.make<readonly PlanJob[]>([]);

  const runs = Layer.succeed(
    PlanRuns,
    PlanRuns.of({
      start: (job) => Ref.update(started, (all) => [...all, job]),
    })
  );

  return {
    layer: Layer.mergeAll(
      memoryPlanStoreLayer.pipe(
        Layer.provideMerge(SecureRandom.layerWebCrypto)
      ),
      historyFor(connected),
      runs
    ),
    started,
  };
});

describe("coaching capabilities", () => {
  it.effect("refuses a plan request until Suunto is connected", () =>
    Effect.gen(function* refusesWithoutSuunto() {
      const { layer, started } = yield* harness(false);

      const program = Effect.gen(function* attempt() {
        const error = yield* requestPlan.handler(goal).pipe(Effect.flip);
        const plans = yield* listPlans.handler({});
        const status = yield* suuntoStatus.handler({});

        return { error, plans, status };
      }).pipe(
        Effect.provideService(CurrentAthlete, athlete("a")),
        Effect.provide(layer)
      );

      const { error, plans, status } = yield* program;

      expect(error._tag).toBe("SuuntoNotConnected");
      expect(plans).toStrictEqual([]);
      expect(status).toStrictEqual({ connected: false });
      expect(yield* Ref.get(started)).toStrictEqual([]);
    })
  );

  it.effect("stores a pending plan and starts exactly one run for it", () =>
    Effect.gen(function* startsOneRun() {
      const { layer, started } = yield* harness(true);

      const { plans, record, reread } = yield* Effect.gen(function* request() {
        const created = yield* requestPlan.handler(goal);

        return {
          plans: yield* listPlans.handler({}),
          record: created,
          reread: yield* readPlan.handler({ planId: created.id }),
        };
      }).pipe(
        Effect.provideService(CurrentAthlete, athlete("a")),
        Effect.provide(layer)
      );

      expect(record.status).toStrictEqual(
        PlanStatusSchema.cases.Pending.make({})
      );
      expect(record.goal).toStrictEqual(goal);
      expect(reread).toStrictEqual(record);
      expect(plans).toStrictEqual([record]);
      expect(yield* Ref.get(started)).toStrictEqual([
        PlanJobSchema.cases.FirstDraft.make({ record }),
      ]);
    })
  );

  it.effect("hides one athlete's plans from another", () =>
    Effect.gen(function* isolatesAthletes() {
      const { layer } = yield* harness(true);

      const { error, others, own, saved } = yield* Effect.gen(
        function* crossRead() {
          const created = yield* requestPlan
            .handler(goal)
            .pipe(Effect.provideService(CurrentAthlete, athlete("a")));

          const identified = yield* identifyDraft(oneWeekDraft);
          yield* (yield* PlanStore).complete(created.id, identified);

          const ownRecord = yield* readPlan
            .handler({ planId: created.id })
            .pipe(Effect.provideService(CurrentAthlete, athlete("a")));

          return yield* Effect.gen(function* asOther() {
            return {
              error: yield* readPlan
                .handler({ planId: created.id })
                .pipe(Effect.flip),
              others: yield* listPlans.handler({}),
              own: ownRecord,
              saved: identified,
            };
          }).pipe(Effect.provideService(CurrentAthlete, athlete("b")));
        }
      ).pipe(Effect.provide(layer));

      expect(own.blocks.map((block) => block.weeks)).toStrictEqual([
        saved.weeks,
      ]);
      expect(error._tag).toBe("UnknownPlan");
      expect(others).toStrictEqual([]);
    })
  );

  it.effect(
    "refuses a chat turn until Suunto is connected, without asking the model",
    () =>
      Effect.gen(function* refusesChatWithoutSuunto() {
        const { layer } = yield* harness(false);
        const prompts = yield* Ref.make<readonly Prompt.Prompt[]>([]);

        const error = yield* coachTurn
          .handler({ transcript: [] })
          .pipe(
            Effect.flip,
            Effect.provideService(CurrentAthlete, athlete("a")),
            Effect.provide(Layer.mergeAll(layer, chatLayer(prompts)))
          );

        expect(error._tag).toBe("SuuntoNotConnected");
        expect(yield* Ref.get(prompts)).toStrictEqual([]);
      })
  );

  it.effect(
    "sums and lists only the current athlete's training and plans, also for the coach's tools",
    () =>
      Effect.gen(function* isolatesChatReads() {
        const { layer } = yield* harness(true);
        const prompts = yield* Ref.make<readonly Prompt.Prompt[]>([]);
        const services = Layer.mergeAll(layer, chatLayer(prompts));

        yield* requestPlan
          .handler(goal)
          .pipe(
            Effect.provideService(CurrentAthlete, athlete("a")),
            Effect.provide(services)
          );

        const { own, other } = yield* Effect.gen(function* readBoth() {
          return {
            other: yield* trainingSummary
              .handler({ weeks: 4 })
              .pipe(Effect.provideService(CurrentAthlete, athlete("b"))),
            own: yield* trainingSummary
              .handler({ weeks: 4 })
              .pipe(Effect.provideService(CurrentAthlete, athlete("a"))),
          };
        }).pipe(Effect.provide(services));

        yield* coachTurn
          .handler({ message: "What plans do I have?", transcript: [] })
          .pipe(
            Effect.provideService(CurrentAthlete, athlete("b")),
            Effect.provide(services)
          );

        const closing = (yield* Ref.get(prompts)).at(-1);

        const toolResults =
          closing?.content.flatMap((message) =>
            message.role === "tool"
              ? message.content.flatMap((part) =>
                  part.type === "tool-result" ? [part.result] : []
                )
              : []
          ) ?? [];

        expect(own.weeks.map((week) => week.minutes)).toStrictEqual([45]);
        expect(other.weeks).toStrictEqual([]);
        expect(toolResults).toStrictEqual([[]]);
      })
  );
});
