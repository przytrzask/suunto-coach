import { describe, expect, it } from "@effect/vitest";
import { memoryPlanStoreLayer, PlanStore } from "@rat-stack/core";
import type { PlanId, PlanRecord } from "@rat-stack/core/contracts";
import { PlanFailureReasonSchema } from "@rat-stack/core/contracts";
import { Effect, Layer, Match, Predicate, Schema } from "effect";
import * as SecureRandom from "effect/crypto/SecureRandom";
import { TestClock } from "effect/testing";

import { makeD1PlanStore } from "../src/d1-plan-store.js";
import { athleteId, draft, halfMarathon, ironman } from "./fixtures.js";
import { sqliteD1 } from "./sqlite-d1.js";

const Athlete = Schema.Literals(["a", "b"]);

const PlanRef = Schema.Int.check(Schema.isBetween({ maximum: 7, minimum: 0 }));

const CommandSchema = Schema.Union([
  Schema.TaggedStruct("Create", {
    athlete: Athlete,
    goal: Schema.Literals([0, 1]),
  }),
  Schema.TaggedStruct("Complete", { plan: PlanRef }),
  Schema.TaggedStruct("Fail", {
    plan: PlanRef,
    reason: Schema.Literals(["CoachUnavailable", "TrainingHistoryUnavailable"]),
  }),
  Schema.TaggedStruct("Read", { athlete: Athlete, plan: PlanRef }),
  Schema.TaggedStruct("List", {
    athlete: Athlete,
    limit: Schema.Int.check(Schema.isBetween({ maximum: 6, minimum: 0 })),
  }),
]);

type Command = typeof CommandSchema.Type;

interface Subject {
  readonly ids: PlanId[];
  readonly store: PlanStore["Service"];
}

const pick = (subject: Subject, plan: number) =>
  subject.ids.length === 0 ? undefined : subject.ids[plan % subject.ids.length];

const observe = (subject: Subject, record: PlanRecord) => ({
  ...record,
  id: subject.ids.indexOf(record.id),
});

const apply = (subject: Subject, command: Command) =>
  Match.valueTags(command, {
    Complete: ({ plan }) => {
      const planId = pick(subject, plan);

      return planId === undefined
        ? Effect.succeed("skipped")
        : subject.store.complete(planId, draft).pipe(Effect.as("completed"));
    },
    Create: ({ athlete, goal }) =>
      subject.store
        .create(athleteId(athlete), goal === 0 ? halfMarathon : ironman)
        .pipe(
          Effect.tap((record) =>
            Effect.sync(() => subject.ids.push(record.id))
          ),
          Effect.map((record) => observe(subject, record))
        ),
    Fail: ({ plan, reason }) => {
      const planId = pick(subject, plan);

      return planId === undefined
        ? Effect.succeed("skipped")
        : subject.store
            .fail(planId, PlanFailureReasonSchema.cases[reason].make({}))
            .pipe(Effect.as("failed"));
    },
    List: ({ athlete, limit }) =>
      subject.store.list(athleteId(athlete), limit).pipe(
        Effect.tap((records) =>
          Effect.sync(() => {
            expect(records.every((record) => record.athlete === athlete)).toBe(
              true
            );
          })
        ),
        Effect.map((records) =>
          records.map((record) => observe(subject, record))
        )
      ),
    Read: ({ athlete, plan }) => {
      const planId = pick(subject, plan);

      return planId === undefined
        ? Effect.succeed("skipped")
        : subject.store
            .read(athleteId(athlete), planId)
            .pipe(
              Effect.map((record) =>
                record === undefined ? "hidden" : observe(subject, record)
              )
            );
    },
  });

const memoryStore = PlanStore.use(Effect.succeed).pipe(
  Effect.provide(
    memoryPlanStoreLayer.pipe(Layer.provide(SecureRandom.layerWebCrypto))
  )
);

const d1Store = Effect.suspend(() =>
  makeD1PlanStore({ raw: Effect.succeed(sqliteD1()) })
).pipe(Effect.provide(SecureRandom.layerWebCrypto));

describe("D1 plan store", () => {
  it.effect.prop(
    "answers every sequence of calls exactly like the memory store",
    { commands: Schema.Array(CommandSchema).check(Schema.isMaxLength(40)) },
    ({ commands }) =>
      Effect.gen(function* runCommands() {
        const d1: Subject = { ids: [], store: yield* d1Store };
        const memory: Subject = { ids: [], store: yield* memoryStore };

        for (const command of commands) {
          if (Predicate.isTagged(command, "Create")) {
            yield* TestClock.adjust("1 millis");
          }

          expect(yield* apply(d1, command)).toStrictEqual(
            yield* apply(memory, command)
          );
        }
      }),
    { arbitrary: { runs: 150 } }
  );
});
