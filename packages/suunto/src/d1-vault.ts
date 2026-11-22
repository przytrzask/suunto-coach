import { fileURLToPath } from "node:url";

import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Drizzle from "@alchemy.run/drizzle";
import * as RuntimeContext from "alchemy/RuntimeContext";
import { eq } from "drizzle-orm";
import { Effect, Layer, Schema } from "effect";

import {
  SuuntoClients,
  SuuntoConnections,
  SuuntoSignIns,
  SuuntoToolCatalogs,
} from "./d1-schema.js";
import {
  PendingSignInSchema,
  SuuntoVault,
  SuuntoVaultUnavailable,
} from "./vault.js";

const schemaFile = fileURLToPath(
  new URL("../src/d1-schema.ts", import.meta.url)
);

const migrationDirectory = fileURLToPath(
  new URL("../migrations/", import.meta.url)
);

export const SuuntoDatabase = Effect.gen(function* makeSuuntoDatabase() {
  const migrations = yield* Drizzle.Schema("suunto-d1-schema", {
    dialect: "sqlite",
    out: migrationDirectory,
    schema: schemaFile,
  });

  return yield* Cloudflare.D1.Database("suunto-d1", { migrations });
});

const run = <A, E, R>(operation: string, query: Effect.Effect<A, E, R>) =>
  query.pipe(
    Effect.mapError(
      (cause) => new SuuntoVaultUnavailable({ cause, operation })
    ),
    Effect.provide(RuntimeContext.RuntimeContext.phantom)
  );

export const d1SuuntoVaultLayer = Layer.effect(
  SuuntoVault,
  Effect.gen(function* makeD1SuuntoVault() {
    const database = yield* SuuntoDatabase;
    const client = yield* Cloudflare.D1.QueryDatabase(database);
    const db = yield* Drizzle.D1(client);

    return SuuntoVault.of({
      clientFor: (redirectUri) =>
        run(
          "clientFor",
          db
            .select({ clientId: SuuntoClients.clientId })
            .from(SuuntoClients)
            .where(eq(SuuntoClients.redirectUri, redirectUri))
            .limit(1)
        ).pipe(Effect.map(([row]) => row?.clientId)),
      forgetTokens: (athlete) =>
        run(
          "forgetTokens",
          db
            .delete(SuuntoConnections)
            .where(eq(SuuntoConnections.athleteId, athlete))
        ).pipe(Effect.asVoid),
      saveClient: (redirectUri, clientId) =>
        run(
          "saveClient",
          db
            .insert(SuuntoClients)
            .values({ clientId, redirectUri })
            .onConflictDoUpdate({
              set: { clientId },
              target: SuuntoClients.redirectUri,
            })
        ).pipe(Effect.asVoid),
      savePending: (state, pending) =>
        run(
          "savePending",
          db.insert(SuuntoSignIns).values({
            athleteId: pending.athlete,
            clientId: pending.clientId,
            expiresAt: pending.expiresAt,
            redirectUri: pending.redirectUri,
            state,
            verifier: pending.verifier,
          })
        ).pipe(Effect.asVoid),
      saveSealedTokens: (athlete, sealedTokens) =>
        run(
          "saveSealedTokens",
          db
            .insert(SuuntoConnections)
            .values({ athleteId: athlete, sealedTokens })
            .onConflictDoUpdate({
              set: { sealedTokens },
              target: SuuntoConnections.athleteId,
            })
        ).pipe(Effect.asVoid),
      saveToolCatalog: (catalog) =>
        run(
          "saveToolCatalog",
          db.insert(SuuntoToolCatalogs).values({ catalog })
        ).pipe(Effect.asVoid),
      sealedTokens: (athlete) =>
        run(
          "sealedTokens",
          db
            .select({ sealedTokens: SuuntoConnections.sealedTokens })
            .from(SuuntoConnections)
            .where(eq(SuuntoConnections.athleteId, athlete))
            .limit(1)
        ).pipe(Effect.map(([row]) => row?.sealedTokens)),
      takePending: Effect.fn("SuuntoVault.takePending")(function* takePending(
        state: string
      ) {
        const [row] = yield* run(
          "takePending",
          db
            .delete(SuuntoSignIns)
            .where(eq(SuuntoSignIns.state, state))
            .returning()
        );

        return row === undefined
          ? row
          : yield* Schema.decodeEffect(PendingSignInSchema)({
              athlete: row.athleteId,
              clientId: row.clientId,
              expiresAt: row.expiresAt,
              redirectUri: row.redirectUri,
              verifier: row.verifier,
            }).pipe(
              Effect.mapError(
                (cause) =>
                  new SuuntoVaultUnavailable({
                    cause,
                    operation: "takePending",
                  })
              )
            );
      }),
    });
  })
).pipe(Layer.provide(Cloudflare.D1.QueryDatabaseBinding));
