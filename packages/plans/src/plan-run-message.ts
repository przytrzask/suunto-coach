import { AthleteIdSchema, PlanIdSchema } from "@rat-stack/core/contracts";
import { Schema } from "effect";

export const PlanRunMessageSchema = Schema.Struct({
  athlete: AthleteIdSchema,
  planId: PlanIdSchema,
});

export type PlanRunMessage = typeof PlanRunMessageSchema.Type;
