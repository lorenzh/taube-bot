CREATE TABLE `routines` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_id` text NOT NULL,
	`name` text NOT NULL,
	`schedule` text NOT NULL,
	`prompt` text NOT NULL,
	`timezone` text NOT NULL,
	`enabled` integer NOT NULL,
	`notify` text NOT NULL,
	`catch_up` text NOT NULL,
	`next_run` text,
	`last_run` text,
	`last_status` text
);
--> statement-breakpoint
CREATE INDEX `routines_due` ON `routines` (`next_run`);--> statement-breakpoint
CREATE INDEX `routines_agent` ON `routines` (`agent_id`);--> statement-breakpoint
CREATE TABLE `routine_runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`routine_id` text NOT NULL,
	`request_id` text,
	`at` text NOT NULL,
	`status` text NOT NULL,
	`result` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`routine_id`) REFERENCES `routines`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `routine_runs_request_id_unique` ON `routine_runs` (`request_id`);--> statement-breakpoint
CREATE INDEX `routine_history` ON `routine_runs` (`routine_id`,`id`);--> statement-breakpoint
ALTER TABLE `chat_sessions` ADD `routine_request_id` text;