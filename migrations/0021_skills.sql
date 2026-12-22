CREATE TABLE skill_versions (
 version INTEGER PRIMARY KEY AUTOINCREMENT,
 scope TEXT NOT NULL,
 name TEXT NOT NULL,
 updatedAt TEXT NOT NULL,
 enabled INTEGER,
 bundle TEXT
);
--> statement-breakpoint
CREATE INDEX skill_versions_target ON skill_versions(scope,name,version);
--> statement-breakpoint
CREATE TABLE skill_requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 agentId TEXT NOT NULL,
 scope TEXT NOT NULL,
 name TEXT NOT NULL,
 action TEXT NOT NULL,
 source TEXT NOT NULL,
 ref TEXT NOT NULL,
 createdAt TEXT NOT NULL,
 stamp TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending'
);
--> statement-breakpoint
CREATE INDEX skill_pending ON skill_requests(status,agentId);
--> statement-breakpoint
CREATE TRIGGER skill_cleanup AFTER DELETE ON agents BEGIN
 DELETE FROM skill_versions WHERE scope=OLD.id;
 DELETE FROM skill_requests WHERE scope=OLD.id OR agentId=OLD.id;
END;
