import { fileURLToPath } from "node:url";

import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Drizzle from "@alchemy.run/drizzle";
import { PlanStore, PlanStoreUnavailable } from "@rat-stack/core";
import type { PlanRecord } from "@rat-stack/core/contracts";
import {
  AthleteIdSchema,
  BlockStatusSchema,
  PlanBlockSchema,
  PlanIdSchema,
  PlanRoleSchema,
  PlanStatusSchema,
  PlanWeekSchema,
  TrainingGoalSchema,
  firstBlock,
} from "@rat-stack/core/contracts";
import * as RuntimeContext from "alchemy/RuntimeContext";
import { and, desc, eq, sql } from "drizzle-orm";
import { Clock, DateTime, Effect, Layer, Schema } from "effect";
import { SecureRandom } from "effect/crypto/SecureRandom";

import { Plans } from "./d1-schema.js";

const schemaFile = fileURLToPath(
  new URL("../src/d1-schema.ts", import.meta.url)
);

const migrationDirectory = fileURLToPath(
  new URL("../migrations/", import.meta.url)
);

export const PlansDatabase = Effect.gen(function* makePlansDatabase() {
  const migrations = yield* Drizzle.Schema("plans-d1-schema", {
    dialect: "sqlite",
    out: migrationDirectory,
    schema: schemaFile,
  });

  return yield* Cloudflare.D1.Database("plans-d1", { migrations });
});

const PlanStatusJsonSchema = Schema.fromJsonString(PlanStatusSchema);

const PlanRowSchema = Schema.Struct({
  athlete: AthleteIdSchema,
  createdAt: Schema.String,
  goal: Schema.fromJsonString(TrainingGoalSchema),
  id: PlanIdSchema,
  role: PlanRoleSchema,
  status: PlanStatusJsonSchema,
});

const BlockRowSchema = Schema.Struct({
  block: PlanBlockSchema.fields.block,
  phase: PlanBlockSchema.fields.phase,
  status: Schema.fromJsonString(BlockStatusSchema),
  weeks: Schema.fromJsonString(Schema.Array(PlanWeekSchema)),
});

const ReadRowsSchema = Schema.Tuple([
  Schema.Array(PlanRowSchema),
  Schema.Array(BlockRowSchema),
]);

const PlanRowsSchema = Schema.Array(PlanRowSchema);

const selectPlan =
  "SELECT athlete, created_at AS createdAt, goal, id, role, status FROM plans WHERE athlete = ? AND id = ? LIMIT 1";

const demoteActiveWhenPlanExists =
  "UPDATE plans SET role = 'draft' WHERE athlete = ? AND role = 'active' AND id <> ? AND EXISTS (SELECT 1 FROM plans WHERE athlete = ? AND id = ?)";

const promote = "UPDATE plans SET role = 'active' WHERE athlete = ? AND id = ?";

const selectBlocks =
  "SELECT block, phase, status, weeks FROM plan_blocks WHERE athlete = ? AND plan_id = ? ORDER BY block";

const insertBlockWhilePending =
  "INSERT INTO plan_blocks (athlete, block, phase, plan_id, status, weeks) SELECT athlete, ?, ?, id, ?, ? FROM plans WHERE id = ? AND json_extract(status, '$._tag') = 'Pending'";

const settleWhilePending =
  "UPDATE plans SET status = ? WHERE id = ? AND json_extract(status, '$._tag') = 'Pending'";

const unavailable = (cause: unknown) => new PlanStoreUnavailable({ cause });

const run = <A, E, R>(query: Effect.Effect<A, E, R>) =>
  query.pipe(
    Effect.mapError(unavailable),
    Effect.provide(RuntimeContext.RuntimeContext.phantom)
  );

const encodeStatus = (status: PlanRecord["status"]) =>
  Schema.encodeEffect(PlanStatusJsonSchema)(status).pipe(
    Effect.mapError(unavailable)
  );

const isPending = sql`json_extract(${Plans.status}, '$._tag') = 'Pending'`;

export const makeD1PlanStore = Effect.fn("makeD1PlanStore")(
  function* makeD1PlanStore(
    client: Pick<Cloudflare.D1.QueryDatabaseClient, "raw">
  ) {
    const random = yield* SecureRandom;
    const db = yield* Drizzle.D1(client);

    const settle = (planId: PlanRecord["id"], status: PlanRecord["status"]) =>
      encodeStatus(status).pipe(
        Effect.flatMap((encoded) =>
          run(
            db
              .update(Plans)
              .set({ status: encoded })
              .where(and(eq(Plans.id, planId), isPending))
          )
        ),
        Effect.asVoid
      );

    const batch = (
      statements: readonly (readonly [string, readonly unknown[]])[]
    ) =>
      run(
        db.$client.batch(
          statements.map(([text, params]) => db.$client.unsafe(text, params))
        )
      );

    return PlanStore.of({
      activate: (athlete, planId) =>
        batch([
          [demoteActiveWhenPlanExists, [athlete, planId, athlete, planId]],
          [promote, [athlete, planId]],
        ]).pipe(Effect.asVoid),
      complete: Effect.fn("D1PlanStore.complete")(
        function* complete(planId, draft) {
          const status = yield* encodeStatus(
            PlanStatusSchema.cases.Ready.make({
              phases: draft.phases,
              rationale: draft.rationale,
            })
          );

          const row = yield* Schema.encodeEffect(BlockRowSchema)(
            firstBlock(draft)
          ).pipe(Effect.mapError(unavailable));

          yield* batch([
            [
              insertBlockWhilePending,
              [row.block, row.phase, row.status, row.weeks, planId],
            ],
            [settleWhilePending, [status, planId]],
          ]);
        }
      ),
      create: Effect.fn("D1PlanStore.create")(function* create(athlete, goal) {
        const id = yield* random
          .uuidV4()
          .pipe(
            Effect.flatMap(Schema.decodeEffect(PlanIdSchema)),
            Effect.mapError(unavailable)
          );

        const createdAt = DateTime.formatIso(
          DateTime.makeUnsafe(yield* Clock.currentTimeMillis)
        );

        const record: PlanRecord = {
          athlete,
          blocks: [],
          createdAt,
          goal,
          id,
          role: "draft",
          status: PlanStatusSchema.cases.Pending.make({}),
        };

        const row = yield* Schema.encodeEffect(PlanRowSchema)({
          athlete,
          createdAt,
          goal,
          id,
          role: record.role,
          status: record.status,
        }).pipe(Effect.mapError(unavailable));

        yield* run(db.insert(Plans).values(row));

        return record;
      }),
      fail: (planId, reason) =>
        settle(planId, PlanStatusSchema.cases.Failed.make({ reason })),
      list: (athlete, limit) =>
        run(
          db
            .select()
            .from(Plans)
            .where(eq(Plans.athlete, athlete))
            .orderBy(desc(Plans.createdAt), desc(Plans.id))
            .limit(limit)
        ).pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(PlanRowsSchema)),
          Effect.mapError(unavailable),
          Effect.map((rows) => rows.map((row) => ({ ...row, blocks: [] })))
        ),
      read: Effect.fn("D1PlanStore.read")(function* read(athlete, planId) {
        const [[plan], blocks] = yield* batch([
          [selectPlan, [athlete, planId]],
          [selectBlocks, [athlete, planId]],
        ]).pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(ReadRowsSchema)),
          Effect.mapError(unavailable)
        );

        return plan === undefined ? undefined : { ...plan, blocks };
      }),
    });
  }
);

export const d1PlanStoreLayer = Layer.effect(
  PlanStore,
  Effect.gen(function* makeD1PlanStoreLayer() {
    const database = yield* PlansDatabase;
    const client = yield* Cloudflare.D1.QueryDatabase(database);

    return yield* makeD1PlanStore(client);
  })
).pipe(Layer.provide(Cloudflare.D1.QueryDatabaseBinding));
