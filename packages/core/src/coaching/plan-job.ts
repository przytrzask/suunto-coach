import { Schema } from "effect";

import { PlanRecordSchema } from "./plan-record.js";

export const PlanJobSchema = Schema.TaggedUnion({
  FirstDraft: { record: PlanRecordSchema },
  NextBlock: { block: Schema.Int, record: PlanRecordSchema },
});

export type PlanJob = typeof PlanJobSchema.Type;
