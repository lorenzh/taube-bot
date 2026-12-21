CREATE TABLE `chat_messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`agent_id` text NOT NULL,
	`chat_session_id` integer NOT NULL,
	`role` text NOT NULL,
	`kind` text,
	`request_id` text NOT NULL,
	`text` text NOT NULL,
	`status` text NOT NULL,
	`abort_reason` text,
	`error_code` text,
	`tools` text NOT NULL,
	`omitted_tools` integer NOT NULL,
	`taube_session_id` text,
	`turn_number` integer,
	`created_at` text NOT NULL,
	FOREIGN KEY (`chat_session_id`) REFERENCES `chat_sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "chat_messages_role_check" CHECK("chat_messages"."role" IN ('user', 'agent', 'notice')),
	CONSTRAINT "chat_messages_status_check" CHECK("chat_messages"."status" IN ('complete', 'aborted', 'failed'))
);
--> statement-breakpoint
CREATE INDEX `chat_messages_agent_idx` ON `chat_messages` (`agent_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `chat_messages_request_role_idx` ON `chat_messages` (`request_id`,`role`) WHERE "chat_messages"."role" <> 'notice';--> statement-breakpoint
CREATE UNIQUE INDEX `chat_messages_notice_idx` ON `chat_messages` (`request_id`,`error_code`) WHERE "chat_messages"."role" = 'notice';--> statement-breakpoint
CREATE UNIQUE INDEX `chat_messages_turn_idx` ON `chat_messages` (`taube_session_id`,`turn_number`);--> statement-breakpoint
CREATE TABLE `chat_runs` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`chat_session_id` integer NOT NULL,
	`agent_id` text NOT NULL,
	`queue_request_id` text NOT NULL,
	`taube_request_id` text NOT NULL,
	`taube_session_id` text,
	`start_id` integer,
	`ended` integer NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`chat_session_id`) REFERENCES `chat_sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chat_runs_taube_request_id_unique` ON `chat_runs` (`taube_request_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `chat_runs_taube_session_id_unique` ON `chat_runs` (`taube_session_id`);--> statement-breakpoint
CREATE INDEX `chat_runs_session_idx` ON `chat_runs` (`chat_session_id`,`seq`);--> statement-breakpoint
CREATE INDEX `chat_runs_queue_request_idx` ON `chat_runs` (`queue_request_id`);--> statement-breakpoint
CREATE TABLE `chat_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`agent_id` text NOT NULL,
	`backend` text NOT NULL,
	`started_at` text NOT NULL,
	`closed_at` text
);
--> statement-breakpoint
CREATE INDEX `chat_sessions_agent_idx` ON `chat_sessions` (`agent_id`,`id`);--> statement-breakpoint
CREATE TABLE `chat_new_session_requests` (
	`request_id` text PRIMARY KEY NOT NULL,
	`agent_id` text NOT NULL,
	`created_at` text NOT NULL
);
