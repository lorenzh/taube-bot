ALTER TABLE `chat_sessions` ADD `title` text;--> statement-breakpoint
ALTER TABLE `chat_new_session_requests` ADD `chat_session_id` integer;--> statement-breakpoint
CREATE INDEX `chat_messages_session_idx` ON `chat_messages` (`chat_session_id`,`id`);