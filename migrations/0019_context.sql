CREATE VIRTUAL TABLE memory_search USING fts5(key, text);
--> statement-breakpoint
CREATE TRIGGER memory_insert AFTER INSERT ON memories BEGIN
  INSERT INTO memory_search(rowid,key,text) VALUES (new.id,new.key,new.text);
END;
--> statement-breakpoint
CREATE TRIGGER memory_update AFTER UPDATE OF key,text ON memories BEGIN
  DELETE FROM memory_search WHERE rowid=old.id;
  INSERT INTO memory_search(rowid,key,text) VALUES (new.id,new.key,new.text);
END;
--> statement-breakpoint
CREATE TRIGGER memory_delete AFTER DELETE ON memories BEGIN
  DELETE FROM memory_search WHERE rowid=old.id;
END;

--> statement-breakpoint
CREATE TABLE context_settings (scope TEXT PRIMARY KEY, config TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE summary_jobs (
 session INTEGER PRIMARY KEY REFERENCES chat_sessions(id) ON DELETE CASCADE,
 watermark INTEGER NOT NULL, due TEXT NOT NULL, revision TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX summary_jobs_due ON summary_jobs(due);
--> statement-breakpoint
CREATE TABLE conversation_summaries (
 id INTEGER PRIMARY KEY AUTOINCREMENT, session INTEGER NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
 version INTEGER NOT NULL, watermark INTEGER NOT NULL, status TEXT NOT NULL,
 updated TEXT NOT NULL, model TEXT NOT NULL, effort TEXT NOT NULL, body TEXT,
 UNIQUE(session,version)
);
--> statement-breakpoint
CREATE VIRTUAL TABLE summary_search USING fts5(body);
--> statement-breakpoint
CREATE TRIGGER summary_add AFTER INSERT ON conversation_summaries WHEN new.body IS NOT NULL BEGIN
 INSERT INTO summary_search(rowid,body) VALUES(new.id,json_extract(new.body,'$.topic') || ' ' || json_extract(new.body,'$.full') || ' ' || json_extract(new.body,'$.short'));
END;
--> statement-breakpoint
CREATE TRIGGER summary_delete AFTER DELETE ON conversation_summaries BEGIN
 DELETE FROM summary_search WHERE rowid=old.id;
END;
--> statement-breakpoint
CREATE TABLE context_dispatch (
 request TEXT PRIMARY KEY, session INTEGER NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
 at TEXT NOT NULL, details TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX context_dispatch_age ON context_dispatch(at);
--> statement-breakpoint
CREATE INDEX context_dispatch_session ON context_dispatch(session,at);
--> statement-breakpoint
CREATE TABLE context_source (
 request TEXT NOT NULL REFERENCES context_dispatch(request) ON DELETE CASCADE, kind TEXT NOT NULL,
 source INTEGER NOT NULL, PRIMARY KEY(request,kind,source)
);
--> statement-breakpoint
CREATE INDEX context_source_id ON context_source(kind,source);
--> statement-breakpoint
CREATE TRIGGER context_forget AFTER DELETE ON chat_sessions BEGIN
 DELETE FROM context_dispatch WHERE request IN (SELECT request FROM context_source WHERE kind='summary' AND source=old.id);
END;
--> statement-breakpoint
CREATE TRIGGER context_forget_memory AFTER DELETE ON memories BEGIN
 DELETE FROM context_dispatch WHERE request IN (SELECT request FROM context_source WHERE kind='memory' AND source=old.id);
END;
