# @taube-bot/agents/contracts

## Purpose

Zod schemas, constants and error codes of the agents domain: the `Agent` record as the API returns it and the bodies that create and change one (spec §9.1).

## Public API

`ProposalChange` checks the five actions, `Proposal` includes the server ID and timestamp, `ProposalDecision` restricts the decision to accepted or rejected. `GlobalFiles` validates both global files.

- `Agent`, `CreateAgentInput`, `UpdateAgentInput`: the API shapes of `/api/agents`; the ID derives from the name and cannot be chosen.
- `Backend`, `WorkingMode`, `IdleMinutes`, `AgentName`, `Instruction`, `SetupScript`, `SetupKind`, `SetupScriptState`: field schemas.
- `BACKENDS`, `WORKING_MODES`, `IDLE_MINUTES`, `AGENT_ID_PATTERN` and the other limits (`INSTRUCTION_MAX_BYTES`, `SETUP_TIME_LIMIT_MS`, …).
- `TAUBE_AGENT_ID`, `TAUBE_AGENT_NAME`: the built-in orchestrator, which no other agent can take.
- `SubagentTarget`, `SubagentProfile`: sub-agent backends and profiles that the global instruction lists.
- `AGENTS_ERROR`, `AgentsErrorCode`: error catalog.
- `utf8Length`: byte length used by the size limits.

## Skill schemas

The secondary entry point `@taube-bot/agents/contracts/skills` exports the owner and agent
commands, catalog hits, file bundles, proposals and results. Keeping these schemas out of
the main entry point lets the web app load them only when a skill view opens.

## Tests

`bun nx test agents-contracts`: specs for the agent schemas and the sub-agent targets.
