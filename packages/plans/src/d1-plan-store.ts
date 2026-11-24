import { fileURLToPath } from "node:url";

import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Drizzle from "@alchemy.run/drizzle";
import { PlanStore, PlanStoreUnavailable } from "@rat-stack/core";
import type { PlanRecord } from "@rat-stack/core/contracts";
import {
  AthleteIdSchema,
  PlanIdSchema,
  PlanStatusSchema,
  TrainingGoalSchema,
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

const PlanRowSchema = Schema.Struct({
  athlete: AthleteIdSchema,
  createdAt: Schema.String,
  goal: Schema.fromJsonString(TrainingGoalSchema),
  id: PlanIdSchema,
  status: Schema.fromJsonString(PlanStatusSchema),
});

const unavailable = (cause: unknown) => new PlanStoreUnavailable({ cause });

const run = <A, E, R>(query: Effect.Effect<A, E, R>) =>
  query.pipe(
    Effect.mapError(unavailable),
    Effect.provide(RuntimeContext.RuntimeContext.phantom)
  );

const decodeRow = (row: typeof PlanRowSchema.Encoded) =>
  Schema.decodeEffect(PlanRowSchema)(row).pipe(Effect.mapError(unavailable));

const encodeStatus = (status: PlanRecord["status"]) =>
  Schema.encodeEffect(Schema.fromJsonString(PlanStatusSchema))(status).pipe(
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

    return PlanStore.of({
      complete: (planId, draft) =>
        settle(planId, PlanStatusSchema.cases.Ready.make({ draft })),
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
          createdAt,
          goal,
          id,
          status: PlanStatusSchema.cases.Pending.make({}),
        };

        const row = yield* Schema.encodeEffect(PlanRowSchema)(record).pipe(
          Effect.mapError(unavailable)
        );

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
        ).pipe(Effect.flatMap(Effect.forEach(decodeRow))),
      read: (athlete, planId) =>
        run(
          db
            .select()
            .from(Plans)
            .where(and(eq(Plans.athlete, athlete), eq(Plans.id, planId)))
            .limit(1)
        ).pipe(
          Effect.flatMap(([row]) =>
            row === undefined ? Effect.undefined : decodeRow(row)
          )
        ),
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
