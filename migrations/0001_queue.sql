CREATE TABLE `queue` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`request_id` text NOT NULL,
	`agent_id` text NOT NULL,
	`kind` text NOT NULL,
	`content` text NOT NULL,
	`status` text NOT NULL,
	`feedback_session` text,
	`taube_session_id` text,
	`due_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `queue_request_id_unique` ON `queue` (`request_id`);--> statement-breakpoint
CREATE INDEX `queue_agent_status_due_idx` ON `queue` (`agent_id`,`status`,`due_at`,`seq`);--> statement-breakpoint
CREATE INDEX `queue_taube_session_idx` ON `queue` (`taube_session_id`);