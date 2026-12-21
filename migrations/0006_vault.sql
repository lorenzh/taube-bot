CREATE TABLE `vault_assignments` (
	`entry_id` text NOT NULL,
	`agent_id` text NOT NULL,
	`assigned_at` text NOT NULL,
	PRIMARY KEY(`entry_id`, `agent_id`),
	FOREIGN KEY (`entry_id`) REFERENCES `vault_entries`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `vault_assignments_agent_id_idx` ON `vault_assignments` (`agent_id`);--> statement-breakpoint
CREATE TABLE `vault_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`type` text NOT NULL,
	`host` text,
	`programs` text NOT NULL,
	`open_fields` text NOT NULL,
	`state` text NOT NULL,
	`output_mode` text NOT NULL,
	`created_by` text NOT NULL,
	`orphaned` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `vault_entries_name_idx` ON `vault_entries` (`name`);--> statement-breakpoint
CREATE INDEX `vault_entries_created_by_idx` ON `vault_entries` (`created_by`,`created_at`);--> statement-breakpoint
CREATE TABLE `vault_secret_fields` (
	`entry_id` text NOT NULL,
	`name` text NOT NULL,
	`position` integer NOT NULL,
	`sealed` blob,
	`key_id` text,
	`set_at` text,
	PRIMARY KEY(`entry_id`, `name`),
	FOREIGN KEY (`entry_id`) REFERENCES `vault_entries`(`id`) ON UPDATE no action ON DELETE cascade
);
