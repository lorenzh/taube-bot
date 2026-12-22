# @taube-bot/agents/server-domain

## Purpose

Logic of the agents domain without HTTP: create, rename, change and delete agents with their workspace and home folders (spec §9.1, §3.1), render the instruction files (spec §9.2, §9.3) and run the setup scripts (spec §3.4).

## Public API

`openProposals` submits changes, lists outstanding proposals and accepts or rejects each one at most once. `readGlobalFiles` supplies startup content. `AgentsService.delete` can commit the audit and decision in the deletion transaction after asynchronous cleanup.

- `InstructionFiles.writeGlobalInstructions` updates the global instruction file after a probe and leaves the setup script unchanged.

- `openAgents({ db, dataDir, … })` returns an `AgentsService` on the server's database; `createAgentsService` builds it from ports. With `maxSessions` configured, a working mode change rewrites the workspace instructions. A change to backend, model or effort is rejected during a turn. Otherwise it calls the optional `startNewSession` hook inside the update transaction to close the old chat session.
- `AgentsService`: `list`, `get`, `create`, `update`, `delete`, `ensureTaube`, `onDelete(hook)`. Deleting runs the registered hooks first (`AgentDeletionHook`).
- `slugFromName`, `createAgentFolders`: ID slug and the folders below `DATA`.
- `renderGlobalInstructions`, `renderWorkspaceInstructions`, `createInstructionFiles`: the files the server writes before each start.
- `createAgentSetupScripts`: reads and writes `/workspace/setup.sh`.
- `openSetupRuns`, `createSetupRuns`, `setupHash`, `SetupRunner`: one setup script at a time on the host, at most 15 min each, saved by hash after exit 0.

## Tests

`bun nx test agents-server-domain`: specs for the service, the folders, the slugs and the setup scripts.

`openSkills` combines built-in, global and per-agent skills. It enforces scope and owner approval, guards revisions during downloads and publishes the effective read-only files. See [Skill management](../../../docs/skills.md).
