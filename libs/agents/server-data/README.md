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

## Tests

No specs of its own: the repositories run in the specs of `agents-server-domain` on a migrated in-memory database (`bun nx test agents-server-domain`).
