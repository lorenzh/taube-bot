CREATE TABLE `chat_sections` (
	`message_id` integer PRIMARY KEY NOT NULL,
	`previous_message_id` integer,
	FOREIGN KEY (`message_id`) REFERENCES `chat_messages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`previous_message_id`) REFERENCES `chat_messages`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX chat_sections_previous ON chat_sections(previous_message_id);
--> statement-breakpoint
-- Backfill by agent and insertion order. No message bodies or model calls are needed.
INSERT INTO chat_sections(message_id, previous_message_id)
SELECT id, prior_message
FROM (
  SELECT id, chat_session_id,
    lag(chat_session_id) OVER (PARTITION BY agent_id ORDER BY id) AS prior_session,
    lag(id) OVER (PARTITION BY agent_id, chat_session_id ORDER BY id) AS prior_message
  FROM chat_messages
)
WHERE chat_session_id IS NOT prior_session;
--> statement-breakpoint
-- This also covers late replies, reconciled prompts and synthetic fixtures.
CREATE TRIGGER chat_section_start AFTER INSERT ON chat_messages
WHEN NEW.chat_session_id IS NOT (
  SELECT chat_session_id FROM chat_messages
  WHERE agent_id = NEW.agent_id AND id < NEW.id
  ORDER BY id DESC LIMIT 1
)
BEGIN
  INSERT INTO chat_sections(message_id, previous_message_id)
  SELECT NEW.id, max(id) FROM chat_messages
  WHERE chat_session_id = NEW.chat_session_id AND agent_id = NEW.agent_id AND id < NEW.id;
END;
