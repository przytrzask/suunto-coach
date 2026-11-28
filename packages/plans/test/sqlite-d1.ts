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

const rollbackDirectory = fileURLToPath(
  new URL("../rollbacks/", import.meta.url)
);

const statements = (script: string) =>
  script.replaceAll("--> statement-breakpoint", "");

export const migrations = readdirSync(migrationDirectory)
  .toSorted()
  .map((folder) => ({
    folder,
    sql: statements(
      readFileSync(`${migrationDirectory}${folder}/migration.sql`, "utf-8")
    ),
  }));

export const rollbackFor = (folder: string) =>
  readFileSync(`${rollbackDirectory}${folder}.sql`, "utf-8");

export type Sqlite = DatabaseSync;

export const emptySqlite = (): Sqlite => new DatabaseSync(":memory:");

export const migratedSqlite = () => {
  const sqlite = emptySqlite();

  for (const migration of migrations) {
    sqlite.exec(migration.sql);
  }

  return sqlite;
};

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

const atomically = <A>(sqlite: Sqlite, run: () => A): A => {
  sqlite.exec("BEGIN");

  try {
    const result = run();
    sqlite.exec("COMMIT");

    return result;
  } catch (error) {
    sqlite.exec("ROLLBACK");
    throw error;
  }
};

export const sqliteD1 = (
  recording: {
    readonly batches?: (readonly string[])[];
    readonly queries?: string[];
    readonly sqlite?: DatabaseSync;
  } = {}
): D1Database => {
  const sqlite = recording.sqlite ?? migratedSqlite();

  const rows = (query: string, params: SqlParams) => {
    recording.queries?.push(query);

    return sqlite
      .prepare(query)
      .all(...params)
      .map((row) => ({ ...row }));
  };

  const results = (query: string, params: SqlParams) => ({
    meta: emptyMeta,
    results: rows(query, params),
    success: true as const,
  });

  const bound = new WeakMap<object, { params: SqlParams; query: string }>();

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

    const prepared = {
      all: () => Promise.resolve(results(query, params)),
      bind: (...values: readonly unknown[]) =>
        statement(query, Schema.decodeUnknownSync(SqlParamsSchema)(values)),
      first: () => unsupported("first"),
      raw,
      run: () => unsupported("run"),
    };

    bound.set(prepared, { params, query });

    return prepared;
  };

  const database = {
    batch: (prepared: readonly object[]) =>
      Promise.resolve(
        atomically(sqlite, () =>
          prepared.map((each, index) => {
            const found = bound.get(each);

            if (index === 0) {
              recording.batches?.push(
                prepared.map((item) => bound.get(item)?.query ?? "")
              );
            }

            return found === undefined
              ? unsupported("batch of statements from another database")
              : results(found.query, found.params);
          })
        )
      ),
    dump: () => unsupported("dump"),
    exec: () => unsupported("exec"),
    prepare: (query: string) => statement(query, []),
    withSession: () => unsupported("withSession"),
  };

  // SAFETY: @effect/sql-d1 calls only prepare, bind, all, raw, and batch here, which this facade implements over node:sqlite.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- test fake: the facade implements only the D1 calls @effect/sql-d1 makes.
  return database as D1Database;
};
