import { describe, expect, it } from "@effect/vitest";
import { memoryPlanStoreLayer, PlanStore } from "@rat-stack/core";
import type { PlanId, PlanRecord } from "@rat-stack/core/contracts";
import { PlanFailureReasonSchema } from "@rat-stack/core/contracts";
import { Effect, Layer, Match, Predicate, Schema } from "effect";
import * as SecureRandom from "effect/crypto/SecureRandom";
import { TestClock } from "effect/testing";

import { makeD1PlanStore } from "../src/d1-plan-store.js";
import { athleteId, draft, halfMarathon, ironman } from "./fixtures.js";
import type { Sqlite } from "./sqlite-d1.js";
import {
  emptySqlite,
  migratedSqlite,
  migrations,
  rollbackFor,
  sqliteD1,
} from "./sqlite-d1.js";

const tables = (sqlite: Sqlite) =>
  sqlite
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
    )
    .all()
    .map((row) => row.name);

const planBlocksMigration = migrations.find(({ folder }) =>
  folder.endsWith("_plan_blocks")
);

const planRoleMigration = migrations.find(({ folder }) =>
  folder.endsWith("_plan_role")
);

const columns = (sqlite: Sqlite) =>
  sqlite
    .prepare("SELECT name FROM pragma_table_info('plans') ORDER BY name")
    .all()
    .map((row) => row.name);

const activeIds = (sqlite: Sqlite, athlete: string) =>
  sqlite
    .prepare("SELECT id FROM plans WHERE athlete = ? AND role = 'active'")
    .all(athlete)
    .map((row) => row.id);

const Athlete = Schema.Literals(["a", "b"]);

const BlockNumber = Schema.Literals([2, 3]);

const PlanRef = Schema.Int.check(Schema.isBetween({ maximum: 7, minimum: 0 }));

const CommandSchema = Schema.Union([
  Schema.TaggedStruct("Create", {
    athlete: Athlete,
    goal: Schema.Literals([0, 1]),
  }),
  Schema.TaggedStruct("Complete", { plan: PlanRef }),
  Schema.TaggedStruct("Activate", { athlete: Athlete, plan: PlanRef }),
  Schema.TaggedStruct("AddBlock", {
    athlete: Athlete,
    block: BlockNumber,
    plan: PlanRef,
  }),
  Schema.TaggedStruct("CompleteBlock", { block: BlockNumber, plan: PlanRef }),
  Schema.TaggedStruct("FailBlock", { block: BlockNumber, plan: PlanRef }),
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
    Activate: ({ athlete, plan }) => {
      const planId = pick(subject, plan);

      return planId === undefined
        ? Effect.succeed("skipped")
        : subject.store
            .activate(athleteId(athlete), planId)
            .pipe(Effect.as("activated"));
    },
    AddBlock: ({ athlete, block, plan }) => {
      const planId = pick(subject, plan);

      return planId === undefined
        ? Effect.succeed("skipped")
        : subject.store
            .addBlock(athleteId(athlete), planId, {
              block,
              checkIn: { summary: `Check-in for block ${block}` },
              phase: "Base",
            })
            .pipe(Effect.as("added"));
    },
    Complete: ({ plan }) => {
      const planId = pick(subject, plan);

      return planId === undefined
        ? Effect.succeed("skipped")
        : subject.store.complete(planId, draft).pipe(Effect.as("completed"));
    },
    CompleteBlock: ({ block, plan }) => {
      const planId = pick(subject, plan);

      return planId === undefined
        ? Effect.succeed("skipped")
        : subject.store
            .completeBlock(planId, block, draft.weeks)
            .pipe(Effect.as("completed block"));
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
    FailBlock: ({ block, plan }) => {
      const planId = pick(subject, plan);

      return planId === undefined
        ? Effect.succeed("skipped")
        : subject.store
            .failBlock(
              planId,
              block,
              PlanFailureReasonSchema.cases.CoachUnavailable.make({})
            )
            .pipe(Effect.as("failed block"));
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
    {
      commands: Schema.Array(CommandSchema).check(
        Schema.isMinLength(25),
        Schema.isMaxLength(40)
      ),
    },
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
    { arbitrary: { runs: 1000 } }
  );
});

describe("plan blocks migration", () => {
  it("drops old plans, and its rollback undoes it so it applies again", () => {
    const sqlite = emptySqlite();
    const [first] = migrations;

    sqlite.exec(first?.sql ?? "");
    sqlite.exec(
      "INSERT INTO plans (athlete, created_at, goal, id, status) VALUES ('a', 'now', '{}', 'old', '{}')"
    );
    sqlite.exec(planBlocksMigration?.sql ?? "");

    expect(sqlite.prepare("SELECT id FROM plans").all()).toStrictEqual([]);
    expect(tables(sqlite)).toStrictEqual(["plan_blocks", "plans"]);

    sqlite.exec(rollbackFor(planBlocksMigration?.folder ?? ""));
    expect(tables(sqlite)).toStrictEqual(["plans"]);

    sqlite.exec(planBlocksMigration?.sql ?? "");
    expect(tables(sqlite)).toStrictEqual(["plan_blocks", "plans"]);
  });
});

describe("D1 plan store reads", () => {
  it.effect(
    "reads a plan with its blocks in one batch, and lists without touching blocks",
    () =>
      Effect.gen(function* readsCheaply() {
        const batches: (readonly string[])[] = [];
        const queries: string[] = [];

        const store = yield* Effect.suspend(() =>
          makeD1PlanStore({
            raw: Effect.succeed(
              sqliteD1({ batches, queries, sqlite: migratedSqlite() })
            ),
          })
        ).pipe(Effect.provide(SecureRandom.layerWebCrypto));

        const owner = athleteId("a");
        const record = yield* store.create(owner, halfMarathon);
        yield* store.complete(record.id, draft);

        batches.length = 0;
        queries.length = 0;

        const read = yield* store.read(owner, record.id);

        expect(batches).toHaveLength(1);
        expect(queries).toHaveLength(2);
        expect(read?.blocks.map((block) => block.weeks)).toStrictEqual([
          draft.weeks,
        ]);

        queries.length = 0;
        const listed = yield* store.list(owner, 5);

        expect(listed.map((plan) => plan.blocks)).toStrictEqual([[]]);
        expect(queries.length).toBeGreaterThan(0);
        expect(queries.some((query) => query.includes("plan_blocks"))).toBe(
          false
        );
      })
  );
});

describe("plan role migration", () => {
  it("makes existing plans drafts, and its rollback undoes it so it applies again", () => {
    const sqlite = emptySqlite();

    for (const migration of migrations) {
      if (migration.folder !== planRoleMigration?.folder) {
        sqlite.exec(migration.sql);
      }
    }

    sqlite.exec(
      "INSERT INTO plans (athlete, created_at, goal, id, status) VALUES ('a', 'now', '{}', 'kept', '{}')"
    );
    sqlite.exec(planRoleMigration?.sql ?? "");

    expect(
      sqlite
        .prepare("SELECT role FROM plans")
        .all()
        .map((row) => row.role)
    ).toStrictEqual(["draft"]);

    sqlite.exec(rollbackFor(planRoleMigration?.folder ?? ""));
    expect(columns(sqlite)).not.toContain("role");

    sqlite.exec(planRoleMigration?.sql ?? "");
    expect(columns(sqlite)).toContain("role");
  });

  it("refuses a second active plan for one athlete, but allows one per athlete", () => {
    const sqlite = migratedSqlite();

    const insert = (athlete: string, id: string) => {
      sqlite
        .prepare(
          "INSERT INTO plans (athlete, created_at, goal, id, role, status) VALUES (?, 'now', '{}', ?, 'active', '{}')"
        )
        .run(athlete, id);
    };

    insert("a", "one");
    insert("b", "two");

    expect(() => {
      insert("a", "three");
    }).toThrow(/UNIQUE/u);
  });
});

describe("D1 plan activation", () => {
  it.effect("leaves exactly one active plan when two activations race", () =>
    Effect.gen(function* racingActivations() {
      const sqlite = migratedSqlite();

      const store = yield* Effect.suspend(() =>
        makeD1PlanStore({ raw: Effect.succeed(sqliteD1({ sqlite })) })
      ).pipe(Effect.provide(SecureRandom.layerWebCrypto));

      const owner = athleteId("a");
      const first = yield* store.create(owner, halfMarathon);
      const second = yield* store.create(owner, ironman);

      yield* store.complete(first.id, draft);
      yield* store.complete(second.id, draft);

      yield* Effect.all(
        [store.activate(owner, first.id), store.activate(owner, second.id)],
        { concurrency: "unbounded" }
      );

      expect(activeIds(sqlite, "a")).toHaveLength(1);
    })
  );
});
