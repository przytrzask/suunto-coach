// @effect-diagnostics-next-line nodeBuiltinImport:off -- the D1 facade loads the migration SQL synchronously before any Effect runtime exists
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

import type * as Cloudflare from "@alchemy.run/cloudflare";
import type { Effect } from "effect";
import { Schema } from "effect";

type D1Database = Effect.Success<Cloudflare.D1.QueryDatabaseClient["raw"]>;

const SqlParamsSchema = Schema.Array(
  Schema.Union([
    Schema.String,
    Schema.Finite,
    Schema.BigInt,
    Schema.Null,
    Schema.Uint8Array,
  ])
);

type SqlParams = typeof SqlParamsSchema.Type;

const migrationDirectory = fileURLToPath(
  new URL("../migrations/", import.meta.url)
);

const migrations = readdirSync(migrationDirectory)
  .toSorted()
  .map((folder) =>
    readFileSync(`${migrationDirectory}${folder}/migration.sql`, "utf-8")
  );

const emptyMeta = {
  changed_db: false,
  changes: 0,
  duration: 0,
  last_row_id: 0,
  rows_read: 0,
  rows_written: 0,
  size_after: 0,
};

const unsupported = (call: string): never => {
  throw new Error(
    `The node:sqlite D1 facade does not implement ${call}. @effect/sql-d1 never calls it. Fix: extend \`packages/plans/test/sqlite-d1.ts\` if a new caller needs it.`
  );
};

export const sqliteD1 = (): D1Database => {
  const sqlite = new DatabaseSync(":memory:");

  for (const migration of migrations) {
    sqlite.exec(migration.replaceAll("--> statement-breakpoint", ""));
  }

  const rows = (query: string, params: SqlParams) =>
    sqlite
      .prepare(query)
      .all(...params)
      .map((row) => ({ ...row }));

  const statement = (query: string, params: SqlParams) => {
    const rowValues = () =>
      rows(query, params).map((row) => Object.values(row));

    function raw(options: {
      columnNames: true;
    }): Promise<[string[], ...unknown[][]]>;
    function raw(options?: { columnNames?: false }): Promise<unknown[][]>;
    function raw(options?: { columnNames?: boolean }): Promise<unknown[][]> {
      const [first] = rows(query, params);

      return Promise.resolve(
        options?.columnNames === true
          ? [Object.keys(first ?? {}), ...rowValues()]
          : rowValues()
      );
    }

    return {
      all: () =>
        Promise.resolve({
          meta: emptyMeta,
          results: rows(query, params),
          success: true as const,
        }),
      bind: (...values: readonly unknown[]) =>
        statement(query, Schema.decodeUnknownSync(SqlParamsSchema)(values)),
      first: () => unsupported("first"),
      raw,
      run: () => unsupported("run"),
    };
  };

  const database = {
    batch: () => unsupported("batch"),
    dump: () => unsupported("dump"),
    exec: () => unsupported("exec"),
    prepare: (query: string) => statement(query, []),
    withSession: () => unsupported("withSession"),
  };

  // SAFETY: @effect/sql-d1 calls only prepare, bind, all, and raw here, which this facade implements over node:sqlite.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- test fake: the facade implements only the D1 calls @effect/sql-d1 makes.
  return database as D1Database;
};
