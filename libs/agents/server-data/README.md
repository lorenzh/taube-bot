# @taube-bot/agents/server-data

## Purpose

Drizzle tables and repositories of the agents domain: the agent records (spec §9.1) and the hashes of the setup scripts that last ran with exit 0 (spec §3.4).

## Public API

`proposalRepository` persists pending changes, decisions, prompt delivery and the global files. `AgentRepository.remove` can commit a related decision inside the removal transaction.

- `agents`, `AgentRow`: the `agents` table.
- `createAgentRepository(db)`, `AgentRepository`, `AgentChanges`: records; a change never writes the ID or the creation time. `remove` keeps the ID in `deleted_agent_ids`, and `isIdTaken` counts those IDs, so a deleted agent's ID is never given out again.
- `deletedAgentIds`, `DeletedAgentIdRow`: the `deleted_agent_ids` table.
- `agentSetupHashes`, `AgentSetupHashesRow`: the `agent_setup_hashes` table.
- `createSetupHashRepository(db)`, `SetupHashRepository`, `StoredSetupHashes`: read and save the global and agent script hashes.

`createSkillInstaller()` returns a `SkillInstaller` that searches the public catalog, inspects public GitHub repositories and downloads a named skill at a fixed commit over the private installer socket.

`assertPublicText` rejects NUL characters and common credential patterns. `skillStore` persists skill revisions and approval requests. `SkillStore` and `SkillRevision` describe that storage interface and its revisions. See [Skill management](../../../docs/skills.md).

## Tests

`bun nx test agents-server-data` checks installer input and file limits. The repositories run in the specs of `agents-server-domain` on a migrated in-memory database (`bun nx test agents-server-domain`).
