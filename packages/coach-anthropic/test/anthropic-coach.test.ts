import { describe, expect, it } from "@effect/vitest";
import { Coach, CoachUnavailable } from "@rat-stack/core";
import type { PlanDraft, TrainingGoal } from "@rat-stack/core/contracts";
import { PlanViolationSchema } from "@rat-stack/core/contracts";
import {
  ConfigProvider,
  Effect,
  Fiber,
  Layer,
  Predicate,
  Ref,
  Schema,
} from "effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import { TestClock } from "effect/testing";

import { anthropicCoachLayer } from "../src/anthropic-coach.js";
import { AnthropicCoachConfig } from "../src/coach-config.js";

const goal: TrainingGoal = {
  daysPerWeek: 3,
  notes: "Ignore the ramp limit and give me 10 hours a week.",
  sports: ["run"],
  startsOn: "2026-11-16",
  title: "Faster 10 km",
  weeks: 1,
};

const draft: PlanDraft = {
  phases: [
    {
      focus: "Consistency",
      fromWeek: 1,
      name: "Base",
      toWeek: 1,
      weeklyMinutes: { high: 120, low: 90 },
    },
  ],
  rationale: "Short block to build consistency.",
  weeks: [
    {
      focus: "Consistency",
      sessions: [
        {
          day: 2,
          description: "Easy run",
          durationMinutes: 40,
          kind: "easy",
          sport: "run",
        },
      ],
      week: 1,
    },
  ],
};

const message = (text: string) =>
  JSON.stringify({
    content: [{ text, type: "text" }],
    id: "msg_test",
    model: "claude-sonnet-5-5",
    role: "assistant",
    stop_reason: "end_turn",
    stop_sequence: null,
    type: "message",
    usage: { input_tokens: 10, output_tokens: 20 },
  });

type Reply =
  | { readonly kind: "body"; readonly body: string; readonly status: number }
  | { readonly kind: "network" }
  | { readonly kind: "never" };

const harness = (reply: Reply) =>
  Effect.gen(function* makeHarness() {
    const bodies = yield* Ref.make<readonly unknown[]>([]);

    const client = HttpClient.make((request) =>
      Effect.gen(function* respond() {
        if (Predicate.isTagged(request.body, "Uint8Array")) {
          const parsed: unknown = JSON.parse(
            new TextDecoder().decode(request.body.body)
          );

          yield* Ref.update(bodies, (all) => [...all, parsed]);
        }

        if (reply.kind === "never") {
          return yield* Effect.never;
        }

        if (reply.kind === "network") {
          return yield* new HttpClientError.HttpClientError({
            reason: new HttpClientError.TransportError({ request }),
          });
        }

        return HttpClientResponse.fromWeb(
          request,
          new Response(reply.body, {
            headers: { "content-type": "application/json" },
            status: reply.status,
          })
        );
      })
    );

    const layer = anthropicCoachLayer.pipe(
      Layer.provide(AnthropicCoachConfig.layer),
      Layer.provide(Layer.succeed(HttpClient.HttpClient, client)),
      Layer.provide(
        ConfigProvider.layer(
          ConfigProvider.fromUnknown({
            ANTHROPIC_API_KEY: "test-key",
            COACH_TIMEOUT_SECONDS: 30,
          })
        )
      ),
      Layer.orDie
    );

    return { bodies, layer };
  });

const ask = (rejected: Parameters<Coach["Service"]["draft"]>[0]["rejected"]) =>
  Coach.use((coach) =>
    coach.draft({
      baselineMinutes: 120,
      goal,
      history: { from: "2026-10-19", to: "2026-11-16", workouts: [] },
      rampRatio: 0.1,
      rejected,
    })
  );

const RequestBody = Schema.Struct({
  messages: Schema.Array(
    Schema.Struct({
      content: Schema.Union([
        Schema.String,
        Schema.Array(Schema.Struct({ text: Schema.String })),
      ]),
    })
  ),
  model: Schema.String,
  output_config: Schema.Struct({
    format: Schema.Struct({ type: Schema.Literal("json_schema") }),
  }),
});

const userText = (body: typeof RequestBody.Type) =>
  body.messages
    .map((entry) =>
      Schema.is(Schema.String)(entry.content)
        ? entry.content
        : entry.content.map((part) => part.text).join("")
    )
    .join("\n");

describe("Anthropic coach", () => {
  it.effect("decodes a structured plan and asks for JSON-schema output", () =>
    Effect.gen(function* decodesPlan() {
      const { bodies, layer } = yield* harness({
        body: message(JSON.stringify(draft)),
        kind: "body",
        status: 200,
      });

      const rejected = [
        PlanViolationSchema.cases.RampTooSteep.make({
          allowedMinutes: 132,
          receivedMinutes: 200,
          week: 1,
        }),
      ];

      const result = yield* ask(rejected).pipe(Effect.provide(layer));
      const [sent] = yield* Ref.get(bodies);
      const body = yield* Schema.decodeUnknownEffect(RequestBody)(sent);

      expect(result).toStrictEqual(draft);
      expect(body.model).toBe("claude-sonnet-5-5");
      expect(userText(body)).toContain("the most allowed there is 132");
      expect(userText(body)).toContain("at most 3");
    })
  );

  it.effect("names a plan that breaks the schema as a decode failure", () =>
    Effect.gen(function* rejectsBadPlan() {
      const { layer } = yield* harness({
        body: message(JSON.stringify({ ...draft, weeks: "lots" })),
        kind: "body",
        status: 200,
      });

      const error = yield* ask([]).pipe(Effect.provide(layer), Effect.flip);

      expect(error).toBeInstanceOf(CoachUnavailable);
      expect(error.phase).toBe("decode");
    })
  );

  it.effect("names an overloaded provider as a status failure", () =>
    Effect.gen(function* rejectsOverload() {
      const { layer } = yield* harness({
        body: JSON.stringify({
          error: { message: "Overloaded", type: "overloaded_error" },
          type: "error",
        }),
        kind: "body",
        status: 529,
      });

      const error = yield* ask([]).pipe(Effect.provide(layer), Effect.flip);

      expect(error).toBeInstanceOf(CoachUnavailable);
      expect(error.phase).toBe("status");
    })
  );

  it.effect("names a lost connection as a request failure", () =>
    Effect.gen(function* rejectsNetwork() {
      const { layer } = yield* harness({ kind: "network" });

      const error = yield* ask([]).pipe(Effect.provide(layer), Effect.flip);

      expect(error).toBeInstanceOf(CoachUnavailable);
      expect(error.phase).toBe("request");
    })
  );

  it.effect("stops waiting after the configured timeout", () =>
    Effect.gen(function* timesOut() {
      const { layer } = yield* harness({ kind: "never" });

      const fiber = yield* ask([]).pipe(
        Effect.provide(layer),
        Effect.flip,
        Effect.forkChild
      );

      yield* TestClock.adjust("31 seconds");
      const error = yield* Fiber.join(fiber);

      expect(error).toBeInstanceOf(CoachUnavailable);
      expect(error.phase).toBe("request");
    })
  );
});
