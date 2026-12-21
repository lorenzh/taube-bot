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
	`updated_at` text NOT NULL,
	CONSTRAINT "queue_kind_check" CHECK("queue"."kind" IN ('message', 'routine', 'subagent')),
	CONSTRAINT "queue_status_check" CHECK("queue"."status" IN ('waiting', 'sent', 'done', 'failed', 'discarded')),
	CONSTRAINT "queue_feedback_session_check" CHECK("queue"."feedback_session" IS NULL OR "queue"."kind" = 'subagent')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `queue_request_id_unique` ON `queue` (`request_id`);--> statement-breakpoint
CREATE INDEX `queue_agent_status_due_idx` ON `queue` (`agent_id`,`status`,`due_at`,`seq`);--> statement-breakpoint
CREATE UNIQUE INDEX `queue_one_sent_per_agent_idx` ON `queue` (`agent_id`) WHERE "queue"."status" = 'sent';--> statement-breakpoint
CREATE INDEX `queue_agent_kind_created_idx` ON `queue` (`agent_id`,`kind`,`created_at`);--> statement-breakpoint
CREATE INDEX `queue_status_idx` ON `queue` (`status`);--> statement-breakpoint
CREATE INDEX `queue_taube_session_idx` ON `queue` (`taube_session_id`);