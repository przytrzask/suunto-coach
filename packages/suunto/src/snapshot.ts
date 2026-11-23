import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { TrainingHistory } from "@rat-stack/core";
import type { AthleteId } from "@rat-stack/core/contracts";
import {
  AthleteIdSchema,
  TrainingHistorySchema,
} from "@rat-stack/core/contracts";
import { Config, DateTime, Effect, Layer, Option, Schema } from "effect";
import * as Aead from "effect/crypto/Aead";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as FileSystem from "effect/FileSystem";
import { FetchHttpClient } from "effect/http";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Path from "effect/Path";

import { SnapshotFailed } from "./snapshot-failed.js";
import { SuuntoConfig } from "./suunto-config.js";
import { suuntoLayer } from "./suunto-layer.js";
import { SuuntoVault, SuuntoVaultUnavailable } from "./vault.js";

const SNAPSHOT_WEEKS = 16;

const DATABASE_PREFIX = "SuuntoCoach-suunto-d1-prod-";

const SNAPSHOT_FILE = "../../../.dev-data/suunto-history.json";

const ProfileSchema = Schema.fromJsonString(
  Schema.Struct({
    values: Schema.Struct({
      access: Schema.NonEmptyString,
      accountId: Schema.NonEmptyString,
      expires: Schema.Finite,
    }),
  })
);

const D1Response = Schema.Struct({
  errors: Schema.Array(Schema.Unknown),
  result: Schema.Array(
    Schema.Struct({ results: Schema.Array(Schema.Unknown) })
  ),
  success: Schema.Boolean,
});

const DatabaseList = Schema.Struct({
  result: Schema.Array(
    Schema.Struct({ name: Schema.String, uuid: Schema.String })
  ),
});

const ConnectionRow = Schema.Struct({ athlete_id: AthleteIdSchema });

const TokensRow = Schema.Struct({ sealed_tokens: Schema.String });

const cloudflareLogin = Effect.gen(function* cloudflareLogin() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const home = yield* Config.String("HOME");

  const profile = yield* Config.String("ALCHEMY_PROFILE").pipe(
    Config.withDefault("default")
  );

  const file = path.join(
    home,
    ".alchemy",
    "profiles",
    profile,
    "cloudflare.json"
  );

  const login = yield* fs.readFileString(file).pipe(
    Effect.flatMap(Schema.decodeEffect(ProfileSchema)),
    Effect.mapError(
      (cause) =>
        new SnapshotFailed({
          cause,
          message: `No Cloudflare OAuth login in ${file}. Alchemy holds the login the snapshot reuses. Fix: run \`pnpm infra:plan\`, then retry.`,
        })
    )
  );

  const now = yield* DateTime.now;

  if (login.values.expires <= DateTime.toEpochMillis(now)) {
    return yield* new SnapshotFailed({
      cause: "expired",
      message:
        "The Alchemy Cloudflare login has expired. The snapshot reads the prod D1 with it. Fix: run `pnpm infra:plan` to refresh it, then retry.",
    });
  }

  return login.values;
});

const unused = (operation: string) =>
  Effect.fail(
    new SuuntoVaultUnavailable({
      cause: "the snapshot only reads history",
      operation,
    })
  );

const remoteD1 = Effect.gen(function* makeRemoteD1() {
  const login = yield* cloudflareLogin;

  const http = (yield* HttpClient.HttpClient).pipe(
    HttpClient.mapRequest(HttpClientRequest.bearerToken(login.access))
  );

  const api = `https://api.cloudflare.com/client/v4/accounts/${login.accountId}/d1/database`;

  const databases = yield* http.get(api).pipe(
    Effect.flatMap((response) => response.json),
    Effect.flatMap(Schema.decodeUnknownEffect(DatabaseList)),
    Effect.mapError(
      (cause) =>
        new SnapshotFailed({
          cause,
          message:
            "Listing D1 databases failed. The Alchemy login may lack D1 access. Fix: run `pnpm infra:plan`, then retry.",
        })
    )
  );

  const database = databases.result.find((candidate) =>
    candidate.name.startsWith(DATABASE_PREFIX)
  );

  if (database === undefined) {
    return yield* new SnapshotFailed({
      cause: databases.result.map((candidate) => candidate.name),
      message: `No D1 database named ${DATABASE_PREFIX}*. The snapshot reads the prod Suunto vault. Fix: deploy with \`alchemy deploy --stage prod\` first.`,
    });
  }

  const query = (operation: string, sql: string, params: readonly string[]) =>
    HttpClientRequest.post(`${api}/${database.uuid}/query`).pipe(
      HttpClientRequest.bodyJson({ params, sql }),
      Effect.flatMap((request) => http.execute(request)),
      Effect.flatMap((response) => response.json),
      Effect.flatMap(Schema.decodeUnknownEffect(D1Response)),
      Effect.filterOrFail(
        (response) => response.success,
        (response) => response.errors
      ),
      Effect.map((response) => response.result[0]?.results ?? []),
      Effect.mapError(
        (cause) => new SuuntoVaultUnavailable({ cause, operation })
      )
    );

  const vault = SuuntoVault.of({
    clientFor: () => unused("clientFor"),
    forgetTokens: (athlete) =>
      query(
        "forgetTokens",
        "delete from suunto_connections where athlete_id = ?",
        [athlete]
      ).pipe(Effect.asVoid),
    saveClient: () => unused("saveClient"),
    savePending: () => unused("savePending"),
    saveSealedTokens: (athlete, sealed) =>
      query(
        "saveSealedTokens",
        "update suunto_connections set sealed_tokens = ? where athlete_id = ?",
        [sealed, athlete]
      ).pipe(Effect.asVoid),
    saveToolCatalog: () => Effect.void,
    sealedTokens: (athlete) =>
      query(
        "sealedTokens",
        "select sealed_tokens from suunto_connections where athlete_id = ?",
        [athlete]
      ).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(Schema.Array(TokensRow))),
        Effect.map(([row]) => row?.sealed_tokens),
        Effect.mapError(
          (cause) =>
            new SuuntoVaultUnavailable({ cause, operation: "sealedTokens" })
        )
      ),
    takePending: () => unused("takePending"),
  });

  const connectedAthletes = query(
    "connectedAthletes",
    "select athlete_id from suunto_connections",
    []
  ).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.Array(ConnectionRow))),
    Effect.map((rows) => rows.map((row) => row.athlete_id)),
    Effect.mapError(
      (cause) =>
        new SuuntoVaultUnavailable({ cause, operation: "connectedAthletes" })
    )
  );

  return { connectedAthletes, vault };
});

const chooseAthlete = Effect.fn("Snapshot.chooseAthlete")(
  function* chooseAthlete(
    connectedAthletes: Effect.Effect<
      readonly AthleteId[],
      SuuntoVaultUnavailable
    >
  ) {
    const chosen = yield* Config.option(
      Config.String("SUUNTO_SNAPSHOT_ATHLETE")
    );

    if (Option.isSome(chosen)) {
      return yield* Schema.decodeEffect(AthleteIdSchema)(chosen.value);
    }

    const rows = yield* connectedAthletes;
    const [only, ...others] = rows;

    if (only === undefined || others.length > 0) {
      return yield* new SnapshotFailed({
        cause: `${rows.length} connected athletes`,
        message:
          "The snapshot needs exactly one connected athlete to pick. Fix: set `SUUNTO_SNAPSHOT_ATHLETE=<athlete id>` for the run.",
      });
    }

    return only;
  }
);

const crypto = Layer.mergeAll(Aead.layerWebCrypto, Digest.layerWebCrypto).pipe(
  Layer.provideMerge(SecureRandom.layerWebCrypto)
);

const program = Effect.gen(function* snapshot() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const remote = yield* remoteD1;
  const athlete = yield* chooseAthlete(remote.connectedAthletes);
  const today = yield* DateTime.now;

  const window = {
    from: DateTime.formatIsoDateUtc(
      DateTime.subtract(today, { weeks: SNAPSHOT_WEEKS })
    ),
    to: DateTime.formatIsoDateUtc(DateTime.add(today, { days: 1 })),
  };

  const history = yield* TrainingHistory.use((training) =>
    training.recent(athlete, window)
  ).pipe(
    Effect.provide(
      suuntoLayer.pipe(
        Layer.provide(Layer.succeed(SuuntoVault, remote.vault)),
        Layer.provide(SuuntoConfig.layer),
        Layer.provide(crypto)
      )
    )
  );

  const file = yield* path.fromFileUrl(new URL(SNAPSHOT_FILE, import.meta.url));

  const encoded = yield* Schema.encodeEffect(
    Schema.fromJsonString(TrainingHistorySchema)
  )(history);

  yield* fs.makeDirectory(path.dirname(file), { recursive: true });
  yield* fs.writeFileString(file, encoded, { mode: 0o600 });

  const sports = new Map<string, number>();

  for (const workout of history.workouts) {
    sports.set(workout.sport, (sports.get(workout.sport) ?? 0) + 1);
  }

  yield* Effect.logInfo("Saved the Suunto history snapshot").pipe(
    Effect.annotateLogs({
      file,
      from: window.from,
      sports: JSON.stringify(Object.fromEntries(sports)),
      to: window.to,
      workouts: history.workouts.length,
    })
  );
});

NodeRuntime.runMain(
  program.pipe(
    Effect.provide(Layer.mergeAll(FetchHttpClient.layer, NodeServices.layer))
  )
);
