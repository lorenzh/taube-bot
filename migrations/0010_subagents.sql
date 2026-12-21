CREATE TABLE `subagents` (
	`agent_id` text NOT NULL,
	`taube_session_id` text NOT NULL,
	`parent_id` text,
	`grandchild` integer NOT NULL,
	`chat_session_id` integer,
	`taube_scope` text,
	`target` text NOT NULL,
	`model` text,
	`effort` text,
	`request_id` text,
	`title` text NOT NULL,
	`prompt` text,
	`last_event` text NOT NULL,
	`status` text NOT NULL,
	`started_at` text NOT NULL,
	`ended_at` text,
	`result` text,
	`reason` text,
	PRIMARY KEY(`agent_id`, `taube_session_id`)
);
--> statement-breakpoint
CREATE INDEX `subagents_agent_started` ON `subagents` (`agent_id`,`started_at`);