import { describe, expect, it } from "@effect/vitest";
import {
  Auth,
  EmailThrottle,
  RecordingMailer,
  SignInConfig,
  signInLayer,
} from "@rat-stack/auth";
import { toRpcGroup } from "@rat-stack/capability/rpc-group";
import {
  Coach,
  CoachChatConfig,
  PlanRuns,
  PlanStore,
  memoryPlanStoreLayer,
} from "@rat-stack/core";
import {
  accountContracts,
  AccountStatusSchema,
  coachingContracts,
  EmailSchema,
  planDownloadPath,
  SessionIdSchema,
  sessionFilePath,
  StepLengthSchema,
  StepSchema as PlanStepSchema,
  StepTargetSchema,
} from "@rat-stack/core/contracts";
import type { IdentifiedDraft, TrainingGoal } from "@rat-stack/core/contracts";
import { workoutFilesLayer } from "@rat-stack/fit";
import {
  SuuntoConfig,
  memorySuuntoVaultLayer,
  suuntoLayer,
} from "@rat-stack/suunto";
import { ISSUER, MCP_URL, makeFakeSuunto } from "@rat-stack/suunto/testing";
import { RuntimeContext } from "alchemy";
import {
  Context,
  Effect,
  Layer,
  Logger,
  Redacted,
  Ref,
  Result,
  Schema,
  Stream,
} from "effect";
import * as LanguageModel from "effect/ai/LanguageModel";
import * as Aead from "effect/crypto/Aead";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Base64Url from "effect/encoding/Base64Url";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import { RpcClient, RpcSerialization } from "effect/rpc";
import { TestClock } from "effect/testing";

import type { BackendServices } from "../src/backend.js";
import { handleBackend } from "../src/backend.js";

const SITE = "https://coach.test";

const EMAILS = ["runner@example.com", "swimmer@example.com"] as const;

const email = Schema.decodeSync(EmailSchema);

const crypto = Layer.mergeAll(Aead.layerWebCrypto, Digest.layerWebCrypto).pipe(
  Layer.provideMerge(SecureRandom.layerWebCrypto)
);

const COACH_TEXT = "Tell me about the race you have in mind.";

const usage = { inputTokens: {}, outputTokens: {} };

const scriptedModelLayer = Layer.effect(
  LanguageModel.LanguageModel,
  LanguageModel.make({
    generateText: (options) =>
      Effect.succeed(
        options.responseFormat.type === "json"
          ? [
              {
                text: JSON.stringify({ kind: "answer", text: COACH_TEXT }),
                type: "text" as const,
              },
              { reason: "stop" as const, type: "finish" as const, usage },
            ]
          : [{ reason: "stop" as const, type: "finish" as const, usage }]
      ),
    streamText: () => Stream.die("the backend never streams a coach turn"),
  })
);

const planAdapters = Layer.mergeAll(
  memoryPlanStoreLayer,
  scriptedModelLayer,
  Layer.succeed(
    Coach,
    Coach.of({
      detailBlock: () => Effect.die("backend tests never detail a block"),
      draft: () => Effect.die("backend tests never draft a plan"),
    })
  ),
  Layer.succeed(PlanRuns, PlanRuns.of({ start: () => Effect.void })),
  workoutFilesLayer
);

const authAdapters = signInLayer.pipe(
  Layer.provideMerge(Auth.memoryLayer("local-test-secret-with-enough-entropy")),
  Layer.provideMerge(
    Layer.mergeAll(
      RecordingMailer.layer,
      EmailThrottle.memoryLayer(1000, 60),
      SignInConfig.configLayer({
        emailLimit: 1000,
        linkMinutes: 15,
        sessionDays: 30,
      })
    )
  ),
  Layer.provideMerge(RuntimeContext.phantom)
);

type Jar = Ref.Ref<ReadonlyMap<string, string>>;

const cookieHeader = (cookies: ReadonlyMap<string, string>) =>
  [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");

const remember = (jar: Jar, response: Response) =>
  Ref.update(jar, (cookies) => {
    const next = new Map(cookies);

    for (const header of response.headers.getSetCookie()) {
      const [pair = ""] = header.split(";");
      const [name = "", value = ""] = pair.split("=");
      const expired = /max-age=0/iu.test(header) || value === "";

      if (expired) {
        next.delete(name);
      } else {
        next.set(name, value);
      }
    }

    return next;
  });

const harness = Effect.gen(function* makeHarness() {
  const fake = yield* makeFakeSuunto.pipe(
    Effect.provide(Digest.layerWebCrypto)
  );

  const context = yield* Effect.context<
    BackendServices | RecordingMailer
  >().pipe(
    Effect.provide(
      Layer.mergeAll(
        suuntoLayer,
        planAdapters,
        authAdapters,
        CoachChatConfig.configLayer({
          maxMessages: 50,
          maxSteps: 4,
          turnTimeoutSeconds: 30,
        })
      ).pipe(
        Layer.provide(memorySuuntoVaultLayer),
        Layer.provide(Layer.succeed(HttpClient.HttpClient, fake.client)),
        Layer.provide(
          SuuntoConfig.configLayer({
            clientName: "Suunto Coach test",
            issuer: ISSUER,
            mcpUrl: MCP_URL,
            signInMinutes: 10,
            tokenKey: Redacted.make(Base64Url.encode(new Uint8Array(32))),
          })
        ),
        Layer.provideMerge(crypto),
        Layer.orDie
      )
    )
  );

  const mailer = Context.get(context, RecordingMailer);
  const plans = Context.get(context, PlanStore);
  const ip = yield* Ref.make(0);

  const nextIp = Ref.updateAndGet(ip, (count) => count + 1).pipe(
    Effect.map((count) => `198.51.${Math.floor(count / 250)}.${count % 250}`)
  );

  const handle = (jar: Jar, request: Request) =>
    Effect.gen(function* handleRequest() {
      const headers = new Headers(request.headers);
      const cookies = yield* Ref.get(jar);

      headers.set("cookie", cookieHeader(cookies));
      headers.set("cf-connecting-ip", yield* nextIp);
      headers.set("origin", SITE);

      const response = yield* handleBackend(context).pipe(
        Effect.provideService(
          HttpServerRequest.HttpServerRequest,
          HttpServerRequest.fromWeb(new Request(request, { headers }))
        ),
        Effect.map((served) => HttpServerResponse.toWeb(served))
      );

      yield* remember(jar, response);

      return response;
    });

  const send = (jar: Jar, path: string, method = "GET") =>
    handle(jar, new Request(`${SITE}${path}`, { method }));

  const clientFor = (jar: Jar) =>
    HttpClient.make((request) =>
      HttpClientRequest.toWeb(request).pipe(
        Effect.orDie,
        Effect.flatMap((web) => handle(jar, web)),
        Effect.map((response) => HttpClientResponse.fromWeb(request, response))
      )
    );

  const protocolFor = (jar: Jar, path: string) =>
    RpcClient.layerProtocolHttp({ url: `${SITE}${path}` }).pipe(
      Layer.provide([
        Layer.succeed(HttpClient.HttpClient, clientFor(jar)),
        RpcSerialization.layerJson,
      ])
    );

  const coachingAs = (jar: Jar) =>
    RpcClient.make(toRpcGroup(coachingContracts).group).pipe(
      Effect.provide(protocolFor(jar, "/rpc"))
    );

  const accountAs = (jar: Jar) =>
    RpcClient.make(toRpcGroup(accountContracts).group).pipe(
      Effect.provide(protocolFor(jar, "/rpc/account"))
    );

  const lastLink = mailer.sent.pipe(
    Effect.map((sent) => new URL(sent.at(-1)?.link ?? SITE))
  );

  const signIn = Effect.fn("signIn")(function* signIn(
    jar: Jar,
    address: string
  ) {
    yield* (yield* accountAs(jar)).requestSignInLink({ email: email(address) });

    const link = yield* lastLink;

    return yield* send(jar, `${link.pathname}${link.search}`);
  });

  const connect = Effect.fn("connect")(function* connect(jar: Jar) {
    const start = yield* send(jar, "/suunto/connect");
    const location = start.headers.get("location") ?? "";

    if (!location.startsWith("http")) {
      return start;
    }

    const grant = yield* fake.approve(location);

    return yield* send(
      jar,
      `/suunto/callback?${new URLSearchParams({ ...grant }).toString()}`
    );
  });

  const newJar = Ref.make<ReadonlyMap<string, string>>(new Map());

  return {
    accountAs,
    coachingAs,
    connect,
    fake,
    lastLink,
    newJar,
    plans,
    send,
    signIn,
  };
}).pipe(Effect.provide(RuntimeContext.phantom));

const StepSchema = Schema.Struct({
  email: Schema.Literals([0, 1]),
  jar: Schema.Literals([0, 1]),
  kind: Schema.Literals([
    "signIn",
    "signOut",
    "connect",
    "disconnect",
    "status",
  ]),
});

type Step = typeof StepSchema.Type;

describe("backend sessions", () => {
  it.effect.prop(
    "a browser acts only as its signed-in email, and signed-out browsers reach no athlete data",
    {
      steps: Schema.Array(StepSchema).check(
        Schema.isMinLength(1),
        Schema.isMaxLength(12)
      ),
    },
    ({ steps }) =>
      Effect.gen(function* checkSessions() {
        const app = yield* harness;
        const jars = [yield* app.newJar, yield* app.newJar] as const;

        const signedInAs = new Map<number, string>();
        const connected = new Set<string>();

        const signIn = Effect.fn("signInStep")(function* signInStep(
          step: Step
        ) {
          const response = yield* app.signIn(
            jars[step.jar],
            EMAILS[step.email]
          );

          expect(response.headers.get("location")).toBe("/?signin=signed-in");

          signedInAs.set(step.jar, EMAILS[step.email]);
        });

        const signOut = Effect.fn("signOutStep")(function* signOutStep(
          step: Step
        ) {
          const response = yield* app.send(
            jars[step.jar],
            "/auth/sign-out",
            "POST"
          );

          expect(response.headers.get("location")).toBe("/?signin=signed-out");

          signedInAs.delete(step.jar);
        });

        const connect = Effect.fn("connectStep")(function* connectStep(
          step: Step
        ) {
          const owner = signedInAs.get(step.jar);
          const response = yield* app.connect(jars[step.jar]);

          expect(response.headers.get("location")).toBe(
            owner === undefined ? "/" : "/?suunto=connected"
          );

          if (owner !== undefined) {
            connected.add(owner);
          }
        });

        const disconnect = Effect.fn("disconnectStep")(function* disconnectStep(
          step: Step
        ) {
          const owner = signedInAs.get(step.jar);

          const response = yield* app.send(
            jars[step.jar],
            "/suunto/disconnect",
            "POST"
          );

          expect(response.headers.get("location")).toBe(
            owner === undefined ? "/" : "/?suunto=disconnected"
          );

          if (owner !== undefined) {
            connected.delete(owner);
          }
        });

        const status = Effect.fn("statusStep")(function* statusStep(
          step: Step
        ) {
          const owner = signedInAs.get(step.jar);
          const jar = jars[step.jar];

          const account = yield* (yield* app.accountAs(jar)).accountStatus({});

          const suunto = yield* (yield* app.coachingAs(jar))
            .suuntoStatus({})
            .pipe(Effect.result);

          expect(account).toStrictEqual(
            owner === undefined
              ? AccountStatusSchema.cases.SignedOut.make({})
              : AccountStatusSchema.cases.SignedIn.make({ email: email(owner) })
          );
          expect(Result.getOrUndefined(suunto)).toStrictEqual(
            owner === undefined
              ? undefined
              : { connected: connected.has(owner) }
          );
        });

        const run = { connect, disconnect, signIn, signOut, status };

        for (const step of steps) {
          yield* run[step.kind](step);
        }
      }).pipe(Effect.scoped),
    { arbitrary: { runs: 25 }, timeout: 60_000 }
  );

  it.effect(
    "refuses a reused or missing sign-in link and never sets an anonymous cookie",
    () =>
      Effect.gen(function* refusesLinks() {
        const app = yield* harness;
        const jar = yield* app.newJar;

        yield* app.signIn(jar, EMAILS[0]);

        const link = yield* app.lastLink;
        const stranger = yield* app.newJar;

        const reused = yield* app.send(
          stranger,
          `${link.pathname}${link.search}`
        );

        const missing = yield* app.send(stranger, "/auth/verify");
        const rpc = yield* app.send(stranger, "/rpc", "POST");

        expect(reused.headers.get("location")).toBe("/?signin=expired");
        expect(missing.headers.get("location")).toBe("/?signin=expired");
        expect(rpc.status).toBe(401);
        expect(reused.headers.get("set-cookie")).toBeNull();
        expect(rpc.headers.get("set-cookie")).toBeNull();
      }).pipe(Effect.scoped)
  );
});

describe("backend Suunto routes", () => {
  it.effect(
    "logs why a Suunto sign-in failed without the code, state, or athlete id",
    () =>
      Effect.gen(function* logsFailure() {
        const app = yield* harness;
        const jar = yield* app.newJar;
        const lines: string[] = [];

        const capture = Logger.formatJson.pipe(
          Logger.map((line) => lines.push(line))
        );

        yield* app.signIn(jar, EMAILS[0]);

        const start = yield* app.send(jar, "/suunto/connect");

        const grant = yield* app.fake.approve(
          start.headers.get("location") ?? ""
        );

        yield* TestClock.adjust("11 minutes");

        const callback = yield* app
          .send(
            jar,
            `/suunto/callback?${new URLSearchParams({ ...grant }).toString()}`
          )
          .pipe(Effect.provide(Logger.layer([capture])));

        const account = yield* (yield* app.accountAs(jar)).accountStatus({});
        const logged = lines.join("\n");

        expect(account._tag).toBe("SignedIn");
        expect(callback.headers.get("location")).toBe("/?suunto=expired");
        expect(logged).toContain("Suunto sign-in could not finish");
        expect(logged).toContain('"reason":"expired"');
        expect(logged).toContain('"path":"/suunto/callback"');
        expect(logged).not.toContain(grant.code);
        expect(logged).not.toContain(grant.state);
        expect(logged).not.toContain(EMAILS[0]);
      }).pipe(Effect.scoped)
  );

  it.effect("reports a cancelled Suunto sign-in without calling Suunto", () =>
    Effect.gen(function* cancelled() {
      const app = yield* harness;
      const jar = yield* app.newJar;

      yield* app.signIn(jar, EMAILS[0]);

      const response = yield* app.send(
        jar,
        "/suunto/callback?error=access_denied&state=anything"
      );

      expect(response.headers.get("location")).toBe("/?suunto=denied");
      expect((yield* app.fake.state).tokenCalls).toBe(0);
    }).pipe(Effect.scoped)
  );
});

describe("backend /rpc", () => {
  it.effect("answers coachTurn as the session's athlete", () =>
    Effect.gen(function* coachTurnOverRpc() {
      const app = yield* harness;
      const runner = yield* app.newJar;
      const swimmer = yield* app.newJar;

      yield* app.signIn(runner, EMAILS[0]);
      yield* app.connect(runner);
      yield* app.signIn(swimmer, EMAILS[1]);

      const turn = { transcript: [] };

      const reply = yield* (yield* app.coachingAs(runner)).coachTurn(turn);

      const refusal = yield* (yield* app.coachingAs(swimmer))
        .coachTurn(turn)
        .pipe(Effect.flip);

      expect(reply).toStrictEqual({ kind: "answer", text: COACH_TEXT });
      expect(refusal._tag).toBe("SuuntoNotConnected");
    }).pipe(Effect.scoped)
  );
});

const GOAL: TrainingGoal = {
  daysPerWeek: 3,
  notes: "",
  sports: ["run"],
  startsOn: "2027-01-04",
  title: "Spring 10K, base",
  weeks: 4,
};

const SESSION_ID = Schema.decodeSync(SessionIdSchema)(
  "3f1b5c9e-8d2a-4c47-9b1e-2a6f0c7d4e18"
);

const DRAFT: IdentifiedDraft = {
  phases: [
    {
      focus: "Aerobic base",
      fromWeek: 1,
      name: "Base",
      toWeek: 4,
      weeklyMinutes: { high: 200, low: 120 },
    },
  ],
  rationale: "Build easy volume first.",
  weeks: [
    {
      focus: "Easy running",
      sessions: [
        {
          day: 2,
          description: "Relaxed effort.",
          durationMinutes: 40,
          id: SESSION_ID,
          kind: "tempo",
          sport: "run",
          steps: [
            PlanStepSchema.make({
              intent: "work",
              length: StepLengthSchema.cases.Time.make({ seconds: 2400 }),
              name: "Tempo",
              target: StepTargetSchema.cases.HeartRate.make({
                high: 0.88,
                low: 0.82,
              }),
            }),
          ],
          title: "Tempo 40",
        },
      ],
      week: 1,
    },
  ],
};

describe("backend plan downloads", () => {
  it.effect(
    "serves a plan's FIT files only to its athlete, and only once the plan is ready",
    () =>
      Effect.gen(function* downloads() {
        const app = yield* harness;
        const runner = yield* app.newJar;
        const swimmer = yield* app.newJar;
        const stranger = yield* app.newJar;

        yield* app.signIn(runner, EMAILS[0]);
        yield* app.connect(runner);
        yield* app.signIn(swimmer, EMAILS[1]);

        const record = yield* (yield* app.coachingAs(runner)).requestPlan(GOAL);
        const pending = yield* app.send(runner, planDownloadPath(record.id));

        yield* app.plans.complete(record.id, DRAFT);

        const archive = yield* app.send(runner, planDownloadPath(record.id));

        const workout = yield* app.send(
          runner,
          sessionFilePath(record.id, SESSION_ID)
        );

        const otherAthlete = yield* app.send(
          swimmer,
          planDownloadPath(record.id)
        );

        const signedOut = yield* app.send(
          stranger,
          planDownloadPath(record.id)
        );

        const unknownSession = yield* app.send(
          runner,
          sessionFilePath(record.id, "0b0f2c1e-3a4d-4e5f-8a9b-0c1d2e3f4a5b")
        );

        const notAnId = yield* app.send(runner, "/plans/not-a-plan/download");

        const fit = new Uint8Array(
          yield* Effect.promise(() => workout.arrayBuffer())
        );

        expect(pending.status).toBe(409);
        expect(archive.status).toBe(200);
        expect(archive.headers.get("content-type")).toBe("application/zip");
        expect(archive.headers.get("content-disposition")).toContain(
          'filename="Spring 10K base.zip"'
        );
        expect(workout.status).toBe(200);
        expect(workout.headers.get("content-type")).toBe(
          "application/vnd.ant.fit"
        );
        expect(workout.headers.get("content-disposition")).toContain(
          'filename="2027-01-05 Tempo 40.fit"'
        );
        expect(new TextDecoder().decode(fit.subarray(8, 12))).toBe(".FIT");
        expect(otherAthlete.status).toBe(404);
        expect(signedOut.status).toBe(302);
        expect(signedOut.headers.get("location")).toBe("/");
        expect(unknownSession.status).toBe(404);
        expect(notAnId.status).toBe(404);
      }).pipe(Effect.scoped)
  );
});
