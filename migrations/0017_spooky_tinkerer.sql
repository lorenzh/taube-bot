CREATE TABLE `deleted_subagents` (
	`agent_id` text NOT NULL,
	`taube_session_id` text NOT NULL,
	PRIMARY KEY(`agent_id`, `taube_session_id`)
);
