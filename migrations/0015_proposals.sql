CREATE TABLE `global_files` (
	`id` integer PRIMARY KEY NOT NULL,
	`instruction` text NOT NULL,
	`setup_script` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `proposals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`change` text NOT NULL,
	`created_at` text NOT NULL,
	`decision` text,
	`decided_at` text,
	`delivered` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX `pending_proposals` ON `proposals` (`decision`,`id`);