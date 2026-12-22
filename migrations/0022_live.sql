CREATE TABLE live_settings (
 agent_id TEXT PRIMARY KEY REFERENCES agents(id) ON DELETE CASCADE,
 settings TEXT NOT NULL
);
