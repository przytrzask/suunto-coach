ALTER TABLE `plans` ADD `role` text DEFAULT 'draft' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `plans_one_active` ON `plans` (`athlete`) WHERE "plans"."role" = 'active';