CREATE TABLE `agent_setup_hashes` (
	`agent_id` text PRIMARY KEY NOT NULL,
	`global_hash` text,
	`agent_hash` text,
	FOREIGN KEY (`agent_id`) REFERENCES `agents`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `agents` DROP COLUMN `setup_script`;