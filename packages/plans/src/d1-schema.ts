import { sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const Plans = sqliteTable(
  "plans",
  {
    athlete: text("athlete").notNull(),
    createdAt: text("created_at").notNull(),
    goal: text("goal").notNull(),
    id: text("id").primaryKey().notNull(),
    role: text("role").notNull().default("draft"),
    status: text("status").notNull(),
  },
  (table) => [
    index("plans_athlete_created_at").on(table.athlete, table.createdAt),
    uniqueIndex("plans_one_active")
      .on(table.athlete)
      .where(sql`${table.role} = 'active'`),
  ]
);

export const PlanBlocks = sqliteTable(
  "plan_blocks",
  {
    athlete: text("athlete").notNull(),
    block: integer("block").notNull(),
    checkIn: text("check_in"),
    phase: text("phase").notNull(),
    planId: text("plan_id").notNull(),
    status: text("status").notNull(),
    weeks: text("weeks").notNull(),
  },
  (table) => [
    uniqueIndex("plan_blocks_plan_block").on(table.planId, table.block),
    index("plan_blocks_athlete").on(table.athlete),
  ]
);
