import { BlockStatusSchema } from "./plan-record.js";
import type { PlanBlock, PlanRecord } from "./plan-record.js";
import { MAX_DETAILED_WEEKS } from "./training.js";
import type { PlanPhase } from "./training.js";

export interface BlockRange {
  readonly block: number;
  readonly fromWeek: number;
  readonly phase: string;
  readonly toWeek: number;
}

const readyBlocks = (blocks: readonly PlanBlock[]) =>
  blocks.filter((block) => BlockStatusSchema.guards.Ready(block.status));

const lastDetailedWeek = (blocks: readonly PlanBlock[]) =>
  Math.max(
    0,
    ...readyBlocks(blocks).flatMap((block) =>
      block.weeks.map((week) => week.week)
    )
  );

const lastReadyBlock = (blocks: readonly PlanBlock[]) =>
  Math.max(0, ...readyBlocks(blocks).map((block) => block.block));

const phaseOf = (phases: readonly PlanPhase[], week: number) =>
  phases.find((phase) => phase.fromWeek <= week && week <= phase.toWeek);

export const nextBlock = (
  record: Pick<PlanRecord, "blocks" | "goal"> & {
    readonly phases: readonly PlanPhase[];
  }
): BlockRange | undefined => {
  const fromWeek = lastDetailedWeek(record.blocks) + 1;

  if (fromWeek > record.goal.weeks) {
    return undefined;
  }

  const phase = phaseOf(record.phases, fromWeek);

  const phaseEnd = Math.min(
    phase?.toWeek ?? record.goal.weeks,
    record.goal.weeks
  );

  return {
    block: lastReadyBlock(record.blocks) + 1,
    fromWeek,
    phase: phase?.name ?? "",
    toWeek: Math.min(phaseEnd, fromWeek + MAX_DETAILED_WEEKS - 1),
  };
};

export const blockInProgress = (blocks: readonly PlanBlock[]) =>
  blocks.some((block) => BlockStatusSchema.guards.Pending(block.status));
