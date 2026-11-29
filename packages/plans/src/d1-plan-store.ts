import { fileURLToPath } from "node:url";

import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Drizzle from "@alchemy.run/drizzle";
import { PlanStore, PlanStoreUnavailable } from "@rat-stack/core";
import type { PlanBlock, PlanRecord } from "@rat-stack/core/contracts";
import {
  AthleteIdSchema,
  BlockStatusSchema,
  CheckInSchema,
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

const CheckInJsonSchema = Schema.fromJsonString(CheckInSchema);

const BlockRowSchema = Schema.Struct({
  block: PlanBlockSchema.fields.block,
  checkIn: Schema.NullOr(CheckInJsonSchema),
  phase: PlanBlockSchema.fields.phase,
  status: Schema.fromJsonString(BlockStatusSchema),
  weeks: Schema.fromJsonString(Schema.Array(PlanWeekSchema)),
});

const toBlock = ({
  checkIn,
  ...block
}: typeof BlockRowSchema.Type): PlanBlock =>
  checkIn === null ? block : { ...block, checkIn };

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
  "SELECT block, check_in AS checkIn, phase, status, weeks FROM plan_blocks WHERE athlete = ? AND plan_id = ? ORDER BY block";

const insertPendingBlock =
  "INSERT INTO plan_blocks (athlete, block, check_in, phase, plan_id, status, weeks) SELECT athlete, ?, ?, ?, id, ?, '[]' FROM plans WHERE athlete = ? AND id = ? ON CONFLICT (plan_id, block) DO UPDATE SET check_in = excluded.check_in, phase = excluded.phase, status = excluded.status, weeks = '[]' WHERE json_extract(plan_blocks.status, '$._tag') = 'Failed'";

const settleBlockWhilePending =
  "UPDATE plan_blocks SET status = ?, weeks = ? WHERE plan_id = ? AND block = ? AND json_extract(status, '$._tag') = 'Pending'";

const failBlockWhilePending =
  "UPDATE plan_blocks SET status = ? WHERE plan_id = ? AND block = ? AND json_extract(status, '$._tag') = 'Pending'";

const insertBlockWhilePending =
  "INSERT INTO plan_blocks (athlete, block, check_in, phase, plan_id, status, weeks) SELECT athlete, ?, NULL, ?, id, ?, ? FROM plans WHERE id = ? AND json_extract(status, '$._tag') = 'Pending'";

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

const encodeBlockStatus = (status: PlanBlock["status"]) =>
  Schema.encodeEffect(Schema.fromJsonString(BlockStatusSchema))(status).pipe(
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
      addBlock: Effect.fn("D1PlanStore.addBlock")(function* addBlock(
        athlete,
        planId,
        { block, checkIn, phase }
      ) {
        const status = yield* encodeBlockStatus(
          BlockStatusSchema.cases.Pending.make({})
        );

        const encodedCheckIn = yield* Schema.encodeEffect(CheckInJsonSchema)(
          checkIn
        ).pipe(Effect.mapError(unavailable));

        yield* batch([
          [
            insertPendingBlock,
            [block, encodedCheckIn, phase, status, athlete, planId],
          ],
        ]);
      }),
      complete: Effect.fn("D1PlanStore.complete")(
        function* complete(planId, draft) {
          const status = yield* encodeStatus(
            PlanStatusSchema.cases.Ready.make({
              phases: draft.phases,
              rationale: draft.rationale,
            })
          );

          const row = yield* Schema.encodeEffect(BlockRowSchema)({
            ...firstBlock(draft),
            checkIn: null,
          }).pipe(Effect.mapError(unavailable));

          yield* batch([
            [
              insertBlockWhilePending,
              [row.block, row.phase, row.status, row.weeks, planId],
            ],
            [settleWhilePending, [status, planId]],
          ]);
        }
      ),
      completeBlock: Effect.fn("D1PlanStore.completeBlock")(
        function* completeBlock(planId, block, weeks) {
          const status = yield* encodeBlockStatus(
            BlockStatusSchema.cases.Ready.make({})
          );

          const encodedWeeks = yield* Schema.encodeEffect(
            BlockRowSchema.fields.weeks
          )(weeks).pipe(Effect.mapError(unavailable));

          yield* batch([
            [settleBlockWhilePending, [status, encodedWeeks, planId, block]],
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
      failBlock: Effect.fn("D1PlanStore.failBlock")(
        function* failBlock(planId, block, reason) {
          const status = yield* encodeBlockStatus(
            BlockStatusSchema.cases.Failed.make({ reason })
          );

          yield* batch([[failBlockWhilePending, [status, planId, block]]]);
        }
      ),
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

        return plan === undefined
          ? undefined
          : { ...plan, blocks: blocks.map(toBlock) };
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
