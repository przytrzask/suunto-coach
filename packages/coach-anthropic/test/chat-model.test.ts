import { describe, expect, it } from "@effect/vitest";
import {
  CoachChatConfig,
  CoachUnavailable,
  CurrentAthlete,
  TrainingHistory,
  memoryPlanStoreLayer,
  runTurn,
} from "@rat-stack/core";
import {
  AthleteIdSchema,
  CoachReplySchema,
  GoalCardBlockSchema,
} from "@rat-stack/core/contracts";
import { ConfigProvider, Effect, Layer, Predicate, Ref, Schema } from "effect";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import { anthropicChatModelLayer } from "../src/chat-model.js";
import { AnthropicCoachConfig } from "../src/coach-config.js";

const athleteOne = Schema.decodeSync(AthleteIdSchema)("athlete-1");

const usage = { input_tokens: 10, output_tokens: 20 };

const assistant = (content: readonly unknown[], stopReason: string) =>
  JSON.stringify({
    content,
    id: "msg_test",
    model: "claude-sonnet-5-5",
    role: "assistant",
    stop_reason: stopReason,
    stop_sequence: null,
    type: "message",
    usage,
  });

const reply = {
  kind: "answer",
  text: "You have no plans yet. What is your goal?",
};

const toolRoundTrip = [
  assistant(
    [{ id: "toolu_1", input: {}, name: "listPlans", type: "tool_use" }],
    "tool_use"
  ),
  assistant([{ text: "No plans yet.", type: "text" }], "end_turn"),
  assistant([{ text: JSON.stringify(reply), type: "text" }], "end_turn"),
];

const goalReply = Schema.encodeSync(CoachReplySchema)({
  block: GoalCardBlockSchema.make({
    goal: {
      daysPerWeek: 4,
      notes: "",
      raceOn: "2027-04-11",
      sports: ["run", "swim"],
      startsOn: "2027-01-04",
      title: "Half marathon, 11 Apr 2027",
      weeks: 14,
    },
  }),
  kind: "answer",
  text: "Here is your goal.",
});

const goalCardTurn = [
  assistant([{ text: "Ready.", type: "text" }], "end_turn"),
  assistant([{ text: JSON.stringify(goalReply), type: "text" }], "end_turn"),
];

const overloaded = JSON.stringify({
  error: { message: "Overloaded", type: "overloaded_error" },
  type: "error",
});

const harness = (responses: readonly string[], status: number) =>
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

        const index = (yield* Ref.get(bodies)).length - 1;

        return HttpClientResponse.fromWeb(
          request,
          new Response(responses[index] ?? overloaded, {
            headers: { "content-type": "application/json" },
            status,
          })
        );
      })
    );

    const layer = Layer.mergeAll(
      anthropicChatModelLayer.pipe(
        Layer.provide(AnthropicCoachConfig.layer),
        Layer.provide(Layer.succeed(HttpClient.HttpClient, client)),
        Layer.provide(
          ConfigProvider.layer(
            ConfigProvider.fromUnknown({ ANTHROPIC_API_KEY: "test-key" })
          )
        ),
        Layer.orDie
      ),
      CoachChatConfig.configLayer({
        maxMessages: 50,
        maxSteps: 4,
        turnTimeoutSeconds: 30,
      }),
      memoryPlanStoreLayer.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
      Layer.succeed(
        TrainingHistory,
        TrainingHistory.of({
          connected: () => Effect.succeed(true),
          recent: (_athlete, window) =>
            Effect.succeed({ from: window.from, to: window.to, workouts: [] }),
        })
      ),
      Layer.succeed(CurrentAthlete, athleteOne)
    );

    return { bodies, layer };
  });

const Body = Schema.Struct({
  messages: Schema.Array(
    Schema.Struct({
      content: Schema.Union([
        Schema.String,
        Schema.Array(Schema.Struct({ type: Schema.String })),
      ]),
      role: Schema.String,
    })
  ),
  tools: Schema.optionalKey(
    Schema.Array(Schema.Struct({ name: Schema.String }))
  ),
});

const partTypes = (body: typeof Body.Type) =>
  body.messages.flatMap((message) =>
    Schema.is(Schema.String)(message.content)
      ? ["text"]
      : message.content.map((part) => part.type)
  );

describe("Anthropic chat model", () => {
  it.effect(
    "offers the coach tools, answers a tool call with its result, then asks for the typed reply",
    () =>
      Effect.gen(function* roundTrip() {
        const { bodies, layer } = yield* harness(toolRoundTrip, 200);

        const result = yield* runTurn({
          message: "Do I have any plans?",
          transcript: [],
        }).pipe(Effect.provide(layer));

        const sent = yield* Schema.decodeUnknownEffect(Schema.Array(Body))(
          yield* Ref.get(bodies)
        );

        expect(result).toStrictEqual(reply);
        expect(sent).toHaveLength(3);
        expect(
          sent[0]?.tools?.map((tool) => tool.name).toSorted()
        ).toStrictEqual(["listPlans", "trainingSummary"]);
        expect(sent[1] === undefined ? [] : partTypes(sent[1])).toContain(
          "tool_result"
        );
        expect(sent[2] === undefined ? [] : partTypes(sent[2])).toContain(
          "tool_result"
        );
      })
  );

  it.effect(
    "decodes a goal card through the Anthropic structured-output codec",
    () =>
      Effect.gen(function* goalCard() {
        const { layer } = yield* harness(goalCardTurn, 200);

        const result = yield* runTurn({
          message: "Half marathon on 11 April, 4 days a week from 4 January.",
          transcript: [],
        }).pipe(Effect.provide(layer));

        expect(result).toStrictEqual(goalReply);
      })
  );

  it.effect("names an overloaded provider as a status failure", () =>
    Effect.gen(function* overload() {
      const { layer } = yield* harness([overloaded], 529);

      const error = yield* runTurn({ transcript: [] }).pipe(
        Effect.provide(layer),
        Effect.flip
      );

      expect(error).toBeInstanceOf(CoachUnavailable);
      expect(error).toMatchObject({ phase: "status" });
    })
  );
});
