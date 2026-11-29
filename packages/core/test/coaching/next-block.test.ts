import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import type { BlockRange } from "../../src/coaching/next-block.js";
import { nextBlock } from "../../src/coaching/next-block.js";
import type { PlanBlock } from "../../src/coaching/plan-record.js";
import {
  BlockStatusSchema,
  PlanFailureReasonSchema,
} from "../../src/coaching/plan-record.js";
import type { PlanPhase, TrainingGoal } from "../../src/coaching/training.js";
import { MAX_DETAILED_WEEKS } from "../../src/coaching/training.js";

const PlanLayout = Schema.Struct({
  blockSizes: Schema.Array(
    Schema.Int.check(Schema.isBetween({ maximum: 4, minimum: 1 }))
  ).check(Schema.isMaxLength(14)),
  goalWeeks: Schema.Int.check(Schema.isBetween({ maximum: 52, minimum: 1 })),
  phaseSizes: Schema.Array(
    Schema.Int.check(Schema.isBetween({ maximum: 12, minimum: 1 }))
  ).check(Schema.isMinLength(1), Schema.isMaxLength(8)),
  stuck: Schema.Literals(["none", "Pending", "Failed"]),
});

type Layout = typeof PlanLayout.Type;

const phasesFor = (layout: Layout): readonly PlanPhase[] => {
  const phases: PlanPhase[] = [];
  let fromWeek = 1;

  for (const [index, size] of layout.phaseSizes.entries()) {
    if (fromWeek > layout.goalWeeks) {
      break;
    }

    const last = index === layout.phaseSizes.length - 1;

    const toWeek = last
      ? layout.goalWeeks
      : Math.min(layout.goalWeeks, fromWeek + size - 1);

    phases.push({
      focus: "",
      fromWeek,
      name: `Phase ${index + 1}`,
      toWeek,
      weeklyMinutes: { high: 100, low: 50 },
    });
    fromWeek = toWeek + 1;
  }

  return phases;
};

const weeksBetween = (fromWeek: number, toWeek: number) =>
  Array.from({ length: toWeek - fromWeek + 1 }, (_, index) => ({
    focus: "",
    sessions: [],
    week: fromWeek + index,
  }));

const readyBlocks = (layout: Layout): PlanBlock[] => {
  const blocks: PlanBlock[] = [];
  let fromWeek = 1;

  for (const size of layout.blockSizes) {
    const toWeek = Math.min(layout.goalWeeks, fromWeek + size - 1);

    if (fromWeek > toWeek) {
      break;
    }

    blocks.push({
      block: blocks.length + 1,
      phase: "",
      status: BlockStatusSchema.cases.Ready.make({}),
      weeks: weeksBetween(fromWeek, toWeek),
    });
    fromWeek = toWeek + 1;
  }

  return blocks;
};

const stuckBlock = (layout: Layout, block: number): PlanBlock[] => {
  if (layout.stuck === "none") {
    return [];
  }

  return [
    {
      block,
      phase: "",
      status:
        layout.stuck === "Pending"
          ? BlockStatusSchema.cases.Pending.make({})
          : BlockStatusSchema.cases.Failed.make({
              reason: PlanFailureReasonSchema.cases.CoachUnavailable.make({}),
            }),
      weeks: [],
    },
  ];
};

const expectedRange = (
  layout: Layout,
  phases: readonly PlanPhase[],
  ready: readonly PlanBlock[]
): BlockRange | undefined => {
  const detailed = ready.flatMap((block) => block.weeks).length;

  if (detailed >= layout.goalWeeks) {
    return undefined;
  }

  const phase = phases.find(
    (candidate) =>
      candidate.fromWeek <= detailed + 1 && detailed + 1 <= candidate.toWeek
  );

  return {
    block: ready.length + 1,
    fromWeek: detailed + 1,
    phase: phase?.name ?? "",
    toWeek: Math.min(phase?.toWeek ?? 0, detailed + MAX_DETAILED_WEEKS),
  };
};

const goalOf = (weeks: number): TrainingGoal => ({
  daysPerWeek: 3,
  notes: "",
  sports: ["run"],
  startsOn: "2027-01-04",
  title: "Generated goal",
  weeks,
});

const insidePhase = (range: BlockRange, phases: readonly PlanPhase[]) =>
  phases.some(
    (phase) => phase.fromWeek <= range.fromWeek && range.toWeek <= phase.toWeek
  );

describe("next block", () => {
  it.prop(
    "starts right after the last detailed week, spans at most 4 weeks inside one phase, and is absent once every week is detailed",
    { layout: PlanLayout },
    ({ layout }) => {
      const phases = phasesFor(layout);
      const ready = readyBlocks(layout);

      const range = nextBlock({
        blocks: [...ready, ...stuckBlock(layout, ready.length + 1)],
        goal: goalOf(layout.goalWeeks),
        phases,
      });

      expect(range).toStrictEqual(expectedRange(layout, phases, ready));

      if (range !== undefined) {
        expect(range.toWeek - range.fromWeek + 1).toBeLessThanOrEqual(
          MAX_DETAILED_WEEKS
        );
        expect(insidePhase(range, phases)).toBe(true);
      }
    },
    { arbitrary: { runs: 500 } }
  );
});
