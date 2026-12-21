CREATE TABLE `runtime_containers` (
	`agent_id` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`last_activity_at` text,
	`start_id` integer,
	`container_id` text,
	`token_hash` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `runtime_containers_token_hash_unique` ON `runtime_containers` (`token_hash`);