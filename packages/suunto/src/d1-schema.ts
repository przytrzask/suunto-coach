import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const SuuntoClients = sqliteTable("suunto_clients", {
  clientId: text("client_id").notNull(),
  redirectUri: text("redirect_uri").primaryKey().notNull(),
});

export const SuuntoSignIns = sqliteTable("suunto_sign_ins", {
  athleteId: text("athlete_id").notNull(),
  clientId: text("client_id").notNull(),
  expiresAt: integer("expires_at").notNull(),
  redirectUri: text("redirect_uri").notNull(),
  state: text("state").primaryKey().notNull(),
  verifier: text("verifier").notNull(),
});

export const SuuntoConnections = sqliteTable("suunto_connections", {
  athleteId: text("athlete_id").primaryKey().notNull(),
  sealedTokens: text("sealed_tokens").notNull(),
});

export const SuuntoToolCatalogs = sqliteTable("suunto_tool_catalogs", {
  catalog: text("catalog").notNull(),
  id: integer("id").primaryKey({ autoIncrement: true }),
});
