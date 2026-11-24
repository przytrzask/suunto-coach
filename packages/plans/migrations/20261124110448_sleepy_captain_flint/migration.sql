CREATE TABLE `plans` (
	`athlete` text NOT NULL,
	`created_at` text NOT NULL,
	`goal` text NOT NULL,
	`id` text PRIMARY KEY,
	`status` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `plans_athlete_created_at` ON `plans` (`athlete`,`created_at`);