-- Positive rowids identify chat messages. Negative rowids identify result excerpts.
CREATE VIRTUAL TABLE message_search USING fts5(
  body, agent UNINDEXED, session UNINDEXED, anchor UNINDEXED, at UNINDEXED
);
--> statement-breakpoint
CREATE TABLE search_children (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent TEXT NOT NULL,
  child TEXT NOT NULL,
  UNIQUE(agent,child)
);
--> statement-breakpoint
CREATE VIEW search_messages AS
SELECT m.id, m.text || coalesce(char(10) || (
  SELECT group_concat(json_extract(value,'$.title'),char(10)) FROM json_each(m.tools)
), '') AS body, m.agent_id, m.chat_session_id, m.created_at
FROM chat_messages m WHERE m.role IN ('user','agent');
--> statement-breakpoint
CREATE VIEW search_results AS
SELECT -k.id AS id, s.result AS body, s.agent_id, s.chat_session_id,
 (SELECT max(m.id) FROM chat_messages m WHERE m.agent_id=s.agent_id
  AND m.chat_session_id=s.chat_session_id AND m.taube_session_id=s.parent_id) AS anchor,
 coalesce(s.ended_at,s.started_at) AS at
FROM subagents s JOIN search_children k ON k.agent=s.agent_id AND k.child=s.taube_session_id
WHERE s.result IS NOT NULL;
--> statement-breakpoint
INSERT INTO search_children(agent,child)
 SELECT agent_id,taube_session_id FROM subagents WHERE result IS NOT NULL;
--> statement-breakpoint
INSERT INTO message_search(rowid,body,agent,session,anchor,at)
 SELECT id,body,agent_id,chat_session_id,id,created_at FROM search_messages;
--> statement-breakpoint
INSERT INTO message_search(rowid,body,agent,session,anchor,at) SELECT * FROM search_results;
--> statement-breakpoint
CREATE TRIGGER search_chat_messages_insert AFTER INSERT ON chat_messages BEGIN
  INSERT INTO message_search(rowid,body,agent,session,anchor,at)
    SELECT id,body,agent_id,chat_session_id,id,created_at FROM search_messages WHERE id=new.id;
END;
--> statement-breakpoint
CREATE TRIGGER search_chat_messages_update AFTER UPDATE ON chat_messages BEGIN
  DELETE FROM message_search WHERE rowid=old.id;
  INSERT INTO message_search(rowid,body,agent,session,anchor,at)
    SELECT id,body,agent_id,chat_session_id,id,created_at FROM search_messages WHERE id=new.id;
END;
--> statement-breakpoint
CREATE TRIGGER search_chat_messages_delete AFTER DELETE ON chat_messages BEGIN
  DELETE FROM message_search WHERE rowid=old.id;
END;
--> statement-breakpoint
CREATE TRIGGER search_subagents_insert AFTER INSERT ON subagents BEGIN
  INSERT INTO search_children(agent,child) SELECT new.agent_id,new.taube_session_id
    WHERE new.result IS NOT NULL ON CONFLICT(agent,child) DO NOTHING;
  INSERT INTO message_search(rowid,body,agent,session,anchor,at)
    SELECT * FROM search_results WHERE id=-(SELECT id FROM search_children
      WHERE agent=new.agent_id AND child=new.taube_session_id);
END;
--> statement-breakpoint
CREATE TRIGGER search_subagents_update AFTER UPDATE OF result,ended_at,parent_id,chat_session_id ON subagents BEGIN
  DELETE FROM message_search WHERE rowid=-(SELECT id FROM search_children WHERE agent=old.agent_id AND child=old.taube_session_id);
  INSERT INTO search_children(agent,child) SELECT new.agent_id,new.taube_session_id
    WHERE new.result IS NOT NULL ON CONFLICT(agent,child) DO NOTHING;
  INSERT INTO message_search(rowid,body,agent,session,anchor,at)
    SELECT * FROM search_results WHERE id=-(SELECT id FROM search_children
      WHERE agent=new.agent_id AND child=new.taube_session_id);
END;
--> statement-breakpoint
CREATE TRIGGER search_subagents_delete AFTER DELETE ON subagents BEGIN
  DELETE FROM message_search WHERE rowid=-(SELECT id FROM search_children WHERE agent=old.agent_id AND child=old.taube_session_id);
  DELETE FROM search_children WHERE agent=old.agent_id AND child=old.taube_session_id;
END;
