import type { PlanJob } from "@rat-stack/core";
import { PlanJobSchema } from "@rat-stack/core";
import { AthleteIdSchema, PlanIdSchema } from "@rat-stack/core/contracts";
import { Schema } from "effect";

export const PlanRunMessageSchema = Schema.TaggedUnion({
  FirstDraft: { athlete: AthleteIdSchema, planId: PlanIdSchema },
  NextBlock: {
    athlete: AthleteIdSchema,
    block: Schema.Int,
    planId: PlanIdSchema,
  },
});

export type PlanRunMessage = typeof PlanRunMessageSchema.Type;

export const messageFor = (job: PlanJob): PlanRunMessage =>
  PlanJobSchema.match(job, {
    FirstDraft: ({ record }) =>
      PlanRunMessageSchema.cases.FirstDraft.make({
        athlete: record.athlete,
        planId: record.id,
      }),
    NextBlock: ({ block, record }) =>
      PlanRunMessageSchema.cases.NextBlock.make({
        athlete: record.athlete,
        block,
        planId: record.id,
      }),
  });
