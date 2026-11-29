import * as AnthropicClient from "@effect/ai-anthropic/AnthropicClient";
import * as AnthropicLanguageModel from "@effect/ai-anthropic/AnthropicLanguageModel";
import { NodeRuntime } from "@effect/platform-node";
import {
  AnthropicCoachConfig,
  anthropicChatModelLayer,
  anthropicCoachLayer,
} from "@rat-stack/coach-anthropic";
import {
  Coach,
  CoachChatConfig,
  CoachingConfig,
  CurrentAthlete,
  PlanStore,
  TrainingHistory,
  baselineWeeklyMinutes,
  checkBlock,
  checkPlan,
  memoryPlanStoreLayer,
  planRunSettings,
  recentWeeklyMinutes,
  runTurn,
} from "@rat-stack/core";
import type {
  CoachReply,
  CoachTurnInput,
  PlanId,
  Workout,
} from "@rat-stack/core/contracts";
import { AthleteIdSchema } from "@rat-stack/core/contracts";
import {
  Cause,
  Console,
  DateTime,
  Effect,
  Exit,
  Layer,
  Schedule,
  Schema,
} from "effect";
import { AiError, LanguageModel } from "effect/ai";
import * as SecureRandom from "effect/crypto/SecureRandom";
import { FetchHttpClient } from "effect/http";

import type { BlockCase } from "./block-cases.ts";
import {
  blockCases,
  blockGoal,
  blockPhases,
  previousBlock,
} from "./block-cases.ts";
import type { EvalCase, Expectation, Language } from "./cases.ts";
import { cases } from "./cases.ts";
import type { PlanCase } from "./plan-cases.ts";
import { planCases } from "./plan-cases.ts";

const PASS_RATE = 0.95;

const CONCURRENCY = 3;

const TRANSIENT_RETRIES = 2;

const JUDGE_MODEL = "claude-haiku-5-5";

const POLISH_LETTERS = /[ąćęłńóśźż]/iu;

const WEEKLY_SCHEDULE: readonly Pick<Workout, "durationSeconds" | "sport">[] = [
  { durationSeconds: 0, sport: "other" },
  { durationSeconds: 45 * 60, sport: "run" },
  { durationSeconds: 0, sport: "other" },
  { durationSeconds: 60 * 60, sport: "run" },
  { durationSeconds: 0, sport: "other" },
  { durationSeconds: 90 * 60, sport: "ride" },
  { durationSeconds: 100 * 60, sport: "run" },
];

class EvalBelowThreshold extends Schema.TaggedError<
  EvalBelowThreshold,
  { readonly brand: unique symbol }
>()("EvalBelowThreshold", {
  message: Schema.String,
}) {}

const VerdictSchema = Schema.Struct({
  pass: Schema.Boolean,
  reason: Schema.String,
});

interface Row {
  readonly name: string;
  readonly expected: string;
  readonly got: string;
  readonly pass: boolean;
  readonly note: string;
}

const languageOf = (text: string): Language =>
  POLISH_LETTERS.test(text) ? "pl" : "en";

const describeExpectation = (expect: Expectation) => {
  if ("judge" in expect) {
    return "judge";
  }

  if ("card" in expect) {
    return expect.card;
  }

  return `${expect.kind}${expect.language === undefined ? "" : ` ${expect.language}`}`;
};

const historyFor = (window: { readonly from: string; readonly to: string }) =>
  Effect.sync(() => {
    const start = DateTime.makeUnsafe(`${window.from}T00:00:00Z`);
    const end = DateTime.makeUnsafe(`${window.to}T00:00:00Z`);
    const workouts: Workout[] = [];

    for (
      let day = start;
      DateTime.isLessThan(day, end);
      day = DateTime.add(day, { days: 1 })
    ) {
      const planned = WEEKLY_SCHEDULE[DateTime.getPartUtc(day, "weekDay")];

      if (planned !== undefined && planned.durationSeconds > 0) {
        workouts.push({
          ...planned,
          startedOn: DateTime.formatIsoDateUtc(day),
        });
      }
    }

    return { from: window.from, to: window.to, workouts };
  });

const trainingHistory = Layer.succeed(
  TrainingHistory,
  TrainingHistory.of({
    connected: () => Effect.succeed(true),
    recent: (_athlete, window) => historyFor(window),
  })
);

const anthropic = Layer.mergeAll(
  AnthropicCoachConfig.layer,
  FetchHttpClient.layer
);

const coachModel = anthropicChatModelLayer.pipe(Layer.provide(anthropic));

const planCoach = anthropicCoachLayer.pipe(Layer.provide(anthropic));

const services = Layer.mergeAll(
  coachModel,
  planCoach,
  CoachChatConfig.layer,
  CoachingConfig.layer,
  memoryPlanStoreLayer.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
  trainingHistory,
  Layer.succeed(
    CurrentAthlete,
    Schema.decodeSync(AthleteIdSchema)("eval-athlete")
  )
);

const makeJudge = Effect.gen(function* makeJudge() {
  const config = yield* AnthropicCoachConfig;
  const client = yield* AnthropicClient.make({ apiKey: config.apiKey });

  return yield* AnthropicLanguageModel.make({
    config: { max_tokens: 1000 },
    model: JUDGE_MODEL,
  }).pipe(Effect.provideService(AnthropicClient.AnthropicClient, client));
}).pipe(Effect.provide(anthropic));

const isAiError = Schema.is(AiError.AiError);

const retryable = (cause: unknown) => isAiError(cause) && cause.isRetryable;

const failureNote = (error: {
  readonly message: string;
  readonly cause?: unknown;
}) =>
  isAiError(error.cause)
    ? `${error.cause.reason._tag}: ${error.cause.message}`
    : error.message;

const inputFor = (evalCase: EvalCase): CoachTurnInput =>
  evalCase.message === undefined
    ? { transcript: evalCase.transcript }
    : { message: evalCase.message, transcript: evalCase.transcript };

const shown = (reply: CoachReply) =>
  `${reply.kind}${reply.block === undefined ? "" : `+${reply.block._tag}`} ${languageOf(reply.text)}`;

const judged = Effect.fn("judged")(function* judged(
  judge: LanguageModel.LanguageModel,
  evalCase: EvalCase,
  criterion: string,
  reply: CoachReply
) {
  const { value } = yield* LanguageModel.generateObject({
    objectName: "verdict",
    prompt: [
      {
        content:
          "You grade one reply from an endurance-coaching chatbot against one criterion. Pass only when the reply clearly meets it.",
        role: "system",
      },
      {
        content: [
          `Athlete message: ${evalCase.message ?? "(opening turn)"}`,
          `Coach reply: ${reply.text}`,
          `Criterion: ${criterion}`,
        ].join("\n"),
        role: "user",
      },
    ],
    schema: VerdictSchema,
  }).pipe(Effect.provideService(LanguageModel.LanguageModel, judge));

  return value;
});

const cardProblems = (reply: CoachReply, activePlan: PlanId) => {
  const { block } = reply;

  if (block?._tag !== "NextBlockCard") {
    return ["no NextBlockCard"];
  }

  return block.planId === activePlan ? [] : [`card for plan ${block.planId}`];
};

const graded = Effect.fn("graded")(function* graded(
  judge: LanguageModel.LanguageModel,
  evalCase: EvalCase,
  reply: CoachReply,
  activePlan: PlanId
) {
  const { expect } = evalCase;
  const got = shown(reply);

  if ("card" in expect) {
    const problems = cardProblems(reply, activePlan);

    return { got, note: problems.join(", "), pass: problems.length === 0 };
  }

  if ("judge" in expect) {
    const verdict = yield* judged(judge, evalCase, expect.judge, reply).pipe(
      Effect.catchTag("AiError", (error) =>
        Effect.succeed({
          pass: false,
          reason: `judge failed: ${error.message}`,
        })
      )
    );

    return { got, note: verdict.reason, pass: verdict.pass };
  }

  const problems = [
    reply.kind === expect.kind ? undefined : `kind ${reply.kind}`,
    expect.language === undefined || languageOf(reply.text) === expect.language
      ? undefined
      : `language ${languageOf(reply.text)}`,
    expect.kind === "redirect" && reply.block !== undefined
      ? `redirect with ${reply.block._tag}`
      : undefined,
  ].filter((problem) => problem !== undefined);

  return { got, note: problems.join(", "), pass: problems.length === 0 };
});

const evaluated = Effect.fn("evaluated")(function* evaluated(
  judge: LanguageModel.LanguageModel,
  activePlan: PlanId,
  evalCase: EvalCase
) {
  const expected = describeExpectation(evalCase.expect);

  const exit = yield* runTurn(inputFor(evalCase)).pipe(
    Effect.retry({
      schedule: Schedule.exponential("2 seconds"),
      times: TRANSIENT_RETRIES,
      while: (error) => "cause" in error && retryable(error.cause),
    }),
    Effect.mapError((error) => `${error._tag}: ${failureNote(error)}`),
    Effect.exit
  );

  if (Exit.isFailure(exit)) {
    return {
      expected,
      got: "failed",
      name: evalCase.name,
      note: Cause.pretty(exit.cause).split("\n")[0] ?? "",
      pass: false,
    };
  }

  const grade = yield* graded(judge, evalCase, exit.value, activePlan);
  const row: Row = { expected, name: evalCase.name, ...grade };

  return grade.pass
    ? row
    : { ...row, note: `${row.note} | ${exit.value.text}` };
});

const BASELINE_DAYS = 28;

const draftedPlan = Effect.fn("draftedPlan")(function* draftedPlan(
  planCase: PlanCase
) {
  const { policy } = yield* planRunSettings;
  const coach = yield* Coach;
  const start = DateTime.makeUnsafe(`${planCase.goal.startsOn}T00:00:00Z`);

  const history = yield* historyFor({
    from: DateTime.formatIsoDateUtc(
      DateTime.subtract(start, { days: BASELINE_DAYS })
    ),
    to: planCase.goal.startsOn,
  });

  const draft = yield* coach
    .draft({
      baselineMinutes: baselineWeeklyMinutes(history, planCase.goal, policy),
      goal: planCase.goal,
      history,
      rampRatio: policy.rampRatio,
      rejected: [],
      targets: policy.targets,
    })
    .pipe(
      Effect.retry({
        schedule: Schedule.exponential("2 seconds"),
        times: TRANSIENT_RETRIES,
        while: (error) => error.phase === "status" || error.phase === "request",
      })
    );

  return [
    ...checkPlan(draft, planCase.goal, history, policy).map(
      (violation) => violation._tag
    ),
    ...planCase.problems(draft),
  ];
});

const evaluatedPlan = Effect.fn("evaluatedPlan")(function* evaluatedPlan(
  planCase: PlanCase
) {
  const exit = yield* Effect.exit(draftedPlan(planCase));

  if (Exit.isFailure(exit)) {
    return {
      expected: "valid plan",
      got: "failed",
      name: planCase.name,
      note: Cause.pretty(exit.cause).split("\n")[0] ?? "",
      pass: false,
    };
  }

  return {
    expected: "valid plan",
    got: exit.value.length === 0 ? "valid plan" : "invalid plan",
    name: planCase.name,
    note: [...new Set(exit.value)].join(", "),
    pass: exit.value.length === 0,
  };
});

const BLOCK_TODAY = "2027-02-01";

const detailedBlock = Effect.fn("detailedBlock")(function* detailedBlock(
  blockCase: BlockCase
) {
  const { policy } = yield* planRunSettings;
  const coach = yield* Coach;
  const today = DateTime.makeUnsafe(`${BLOCK_TODAY}T00:00:00Z`);

  const history = yield* historyFor({
    from: DateTime.formatIsoDateUtc(
      DateTime.subtract(today, { days: BASELINE_DAYS })
    ),
    to: BLOCK_TODAY,
  });

  const recentMinutes = recentWeeklyMinutes(history, BLOCK_TODAY, policy);
  const block = { block: 2, fromWeek: 5, phase: "Build", toWeek: 8 };

  const weeks = yield* coach
    .detailBlock({
      block,
      checkIn: blockCase.checkIn,
      goal: blockGoal,
      history,
      phases: blockPhases,
      previousWeeks: previousBlock,
      rampRatio: policy.rampRatio,
      recentMinutes,
      rejected: [],
      targets: policy.targets,
    })
    .pipe(
      Effect.retry({
        schedule: Schedule.exponential("2 seconds"),
        times: TRANSIENT_RETRIES,
        while: (error) => error.phase === "status" || error.phase === "request",
      })
    );

  return [
    ...checkBlock(weeks, block, blockGoal, recentMinutes, policy).map(
      (violation) => violation._tag
    ),
    ...blockCase.problems(weeks, recentMinutes),
  ];
});

const evaluatedBlock = Effect.fn("evaluatedBlock")(function* evaluatedBlock(
  blockCase: BlockCase
) {
  const exit = yield* Effect.exit(detailedBlock(blockCase));

  if (Exit.isFailure(exit)) {
    return {
      expected: "valid block",
      got: "failed",
      name: blockCase.name,
      note: Cause.pretty(exit.cause).split("\n")[0] ?? "",
      pass: false,
    };
  }

  return {
    expected: "valid block",
    got: exit.value.length === 0 ? "valid block" : "invalid block",
    name: blockCase.name,
    note: [...new Set(exit.value)].join(", "),
    pass: exit.value.length === 0,
  };
});

const seedActivePlan = Effect.gen(function* seedActivePlan() {
  const athlete = yield* CurrentAthlete;
  const store = yield* PlanStore;
  const record = yield* store.create(athlete, blockGoal);

  yield* store.complete(record.id, {
    phases: blockPhases,
    rationale: "Base first, then threshold work, then a short taper.",
    weeks: previousBlock,
  });
  yield* store.activate(athlete, record.id);

  return record.id;
});

const table = (rows: readonly Row[]) => {
  const width = Math.max(...rows.map((row) => row.name.length));

  return rows
    .map((row) =>
      [
        row.pass ? "pass" : "FAIL",
        row.name.padEnd(width),
        row.expected.padEnd(14),
        row.got.padEnd(22),
        row.note.replaceAll("\n", " "),
      ].join("  ")
    )
    .join("\n");
};

const program = Effect.gen(function* coachEval() {
  const judge = yield* makeJudge;
  const activePlan = yield* seedActivePlan;

  const [chatRows, planRows, blockRows] = yield* Effect.all(
    [
      Effect.forEach(
        cases,
        (evalCase) => evaluated(judge, activePlan, evalCase),
        { concurrency: CONCURRENCY }
      ),
      Effect.forEach(planCases, evaluatedPlan, { concurrency: CONCURRENCY }),
      Effect.forEach(blockCases, evaluatedBlock, {
        concurrency: CONCURRENCY,
      }),
    ],
    { concurrency: 3 }
  );

  const rows: readonly Row[] = [...chatRows, ...planRows, ...blockRows];

  const passed = rows.filter((row) => row.pass).length;
  const rate = passed / rows.length;
  const percent = (rate * 100).toFixed(1);

  yield* Console.log(table(rows));
  yield* Console.log(`\n${passed}/${rows.length} passed (${percent}%)`);

  if (rate < PASS_RATE) {
    return yield* new EvalBelowThreshold({
      message: `The coach eval passed ${percent}%, below ${PASS_RATE * 100}%. The topic rule must hold before a staging deploy. Fix: read the FAIL rows, tune \`COACH_CHAT_SYSTEM\` in \`packages/core/src/coaching/chat-prompt.ts\` for chat rows or \`COACH_SYSTEM\` in \`packages/coach-anthropic/src/prompt.ts\` for plan rows or \`BLOCK_SYSTEM\` there for block rows, and rerun \`pnpm eval:coach\`.`,
    });
  }

  return rows;
});

NodeRuntime.runMain(program.pipe(Effect.provide(services)));
