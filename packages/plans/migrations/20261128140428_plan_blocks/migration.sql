DELETE FROM `plans`;
--> statement-breakpoint
CREATE TABLE `plan_blocks` (
	`athlete` text NOT NULL,
	`block` integer NOT NULL,
	`phase` text NOT NULL,
	`plan_id` text NOT NULL,
	`status` text NOT NULL,
	`weeks` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_blocks_plan_block` ON `plan_blocks` (`plan_id`,`block`);--> statement-breakpoint
CREATE INDEX `plan_blocks_athlete` ON `plan_blocks` (`athlete`);