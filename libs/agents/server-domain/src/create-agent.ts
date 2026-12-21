import {
  DEFAULT_WORKING_MODE,
  TAUBE_AGENT_ID,
  TAUBE_AGENT_NAME,
  type Agent,
  type CreateAgentInput,
} from '@taube-bot/agents/contracts';
import type { AgentRow } from '@taube-bot/agents/server-data';
import { AgentId, ok, type Result } from '@taube-bot/shared/contracts';
import type { AgentsDependencies } from './agents-dependencies';
import { chooseAgentId, type AgentIdError } from './agent-slug';

/** Backend of the built-in agent at its first start; the user can change it like any other. */
const TAUBE_BACKEND = 'claude';

function insertAgent({ repository, folders }: AgentsDependencies, row: AgentRow): Agent {
  // Folders first: a failure there leaves no record without folders.
  folders.create(row.id);
  repository.insert(row);
  return row;
}

function newRow(id: AgentId, input: CreateAgentInput, now: string): AgentRow {
  return {
    id,
    name: input.name,
    backend: input.backend,
    model: input.model ?? null,
    effort: input.effort ?? null,
    workingMode: input.workingMode,
    idleMinutes: input.idleMinutes ?? null,
    instruction: input.instruction,
    setupScript: input.setupScript,
    createdAt: now,
    updatedAt: now,
    lastActivityAt: null,
  };
}

/** Creates an agent with its ID from the name, its workspace and its home (spec §9.1, §9.2). */
export function createAgent(
  deps: AgentsDependencies,
  input: CreateAgentInput,
): Result<Agent, AgentIdError> {
  const id = chooseAgentId(
    input.name,
    (candidate) => deps.repository.find(AgentId.parse(candidate)) !== undefined,
  );
  if (!id.ok) return id;
  return ok(insertAgent(deps, newRow(id.value, input, deps.clock.now().toISOString())));
}

/** The built-in agent always exists (spec §9.1); the server calls this at every start. */
export function ensureTaube(deps: AgentsDependencies): Agent {
  const id = AgentId.parse(TAUBE_AGENT_ID);
  const existing = deps.repository.find(id);
  if (existing !== undefined) {
    deps.folders.create(id);
    return existing;
  }
  const input: CreateAgentInput = {
    name: TAUBE_AGENT_NAME,
    backend: TAUBE_BACKEND,
    workingMode: DEFAULT_WORKING_MODE,
    instruction: '',
    setupScript: '',
  };
  return insertAgent(deps, newRow(id, input, deps.clock.now().toISOString()));
}
