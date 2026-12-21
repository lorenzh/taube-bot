CREATE TABLE `audit_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` integer NOT NULL,
	`type` text NOT NULL,
	`actor` text NOT NULL,
	`agent_id` text,
	`vault_entry_id` text,
	`taube_session_id` text,
	`link` text,
	`run_id` text,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_events_at_idx` ON `audit_events` (`at`);--> statement-breakpoint
CREATE INDEX `audit_events_agent_id_idx` ON `audit_events` (`agent_id`);--> statement-breakpoint
CREATE INDEX `audit_events_vault_entry_id_idx` ON `audit_events` (`vault_entry_id`);--> statement-breakpoint
CREATE INDEX `audit_events_run_id_idx` ON `audit_events` (`run_id`);