import { index, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const Plans = sqliteTable(
  "plans",
  {
    athlete: text("athlete").notNull(),
    createdAt: text("created_at").notNull(),
    goal: text("goal").notNull(),
    id: text("id").primaryKey().notNull(),
    status: text("status").notNull(),
  },
  (table) => [
    index("plans_athlete_created_at").on(table.athlete, table.createdAt),
  ]
);
