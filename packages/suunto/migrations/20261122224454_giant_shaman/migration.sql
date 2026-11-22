CREATE TABLE `suunto_clients` (
	`client_id` text NOT NULL,
	`redirect_uri` text PRIMARY KEY
);
--> statement-breakpoint
CREATE TABLE `suunto_connections` (
	`athlete_id` text PRIMARY KEY,
	`sealed_tokens` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `suunto_sign_ins` (
	`athlete_id` text NOT NULL,
	`client_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`redirect_uri` text NOT NULL,
	`state` text PRIMARY KEY,
	`verifier` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `suunto_tool_catalogs` (
	`catalog` text NOT NULL,
	`id` integer PRIMARY KEY AUTOINCREMENT
);
