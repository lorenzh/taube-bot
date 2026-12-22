CREATE TABLE `memories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`scope` text NOT NULL,
	`key` text NOT NULL,
	`normalized` text NOT NULL,
	`text` text NOT NULL,
	`pinned` integer NOT NULL,
	`source_id` integer,
	`version` integer NOT NULL,
	`created_at` text NOT NULL,
	`author` text NOT NULL,
	`status` text NOT NULL,
	`archive` integer NOT NULL,
	`target_id` integer,
	`target_version` integer
);
--> statement-breakpoint
CREATE INDEX `memory_scope` ON `memories` (`scope`,`status`,`normalized`);--> statement-breakpoint
CREATE INDEX `memory_source` ON `memories` (`source_id`);--> statement-breakpoint
CREATE INDEX `memory_target` ON `memories` (`target_id`);--> statement-breakpoint
CREATE TABLE `memory_versions` (
	`id` integer NOT NULL,
	`version` integer NOT NULL,
	`source_id` integer,
	`data` text NOT NULL,
	PRIMARY KEY(`id`, `version`),
	FOREIGN KEY (`id`) REFERENCES `memories`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `version_source` ON `memory_versions` (`source_id`);--> statement-breakpoint
ALTER TABLE `chat_sessions` ADD `without_memory` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `chat_new_session_requests` ADD `without_memory` integer DEFAULT false NOT NULL;