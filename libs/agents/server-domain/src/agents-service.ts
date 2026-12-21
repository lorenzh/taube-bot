import {
  AGENTS_ERROR,
  TAUBE_AGENT_ID,
  type Agent,
  type CreateAgentInput,
  type UpdateAgentInput,
} from '@taube-bot/agents/contracts';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import type { AgentDeletionHook, AgentsDependencies } from './agents-dependencies';
import type { AgentIdError } from './agent-slug';
import { createAgent, ensureTaube } from './create-agent';
import { deleteAgent, type DeleteAgentError, type DeletedAgent } from './delete-agent';
import { oneAtATime } from './one-at-a-time';
import { toAgent } from './to-agent';
import { updateAgent, type UpdateAgentError } from './update-agent';

export interface AgentsService {
  /** Taube first, the others by name (spec §9.1, §11.1). */
  list(): Agent[];
  get(id: AgentId): Result<Agent, typeof AGENTS_ERROR.notFound>;
  create(input: CreateAgentInput): Result<Agent, AgentIdError>;
  update(id: AgentId, input: UpdateAgentInput): Result<Agent, UpdateAgentError>;
  delete(id: AgentId, commit?: () => void): Promise<Result<DeletedAgent, DeleteAgentError>>;
  /** Creates the built-in agent and its folders when they are missing; call at server start. */
  ensureTaube(): Agent;
  /** Registers cleanup for deleted agents (container, routines, token, vault). */
  onDelete(hook: AgentDeletionHook): void;
}

function byListOrder(a: Agent, b: Agent): number {
  if (a.id === TAUBE_AGENT_ID) return -1;
  if (b.id === TAUBE_AGENT_ID) return 1;
  return (
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id)
  );
}

export function createAgentsService(deps: AgentsDependencies): AgentsService {
  const deletionHooks: AgentDeletionHook[] = [];
  // A second delete of the same agent waits and then finds it gone.
  const deleteOneAtATime = oneAtATime<AgentId, Result<DeletedAgent, DeleteAgentError>>();
  return {
    list: () =>
      deps.repository
        .list()
        .map((row) => toAgent(deps, row))
        .sort(byListOrder),
    get(id) {
      const agent = deps.repository.find(id);
      return agent === undefined ? err(AGENTS_ERROR.notFound) : ok(toAgent(deps, agent));
    },
    create: (input) => createAgent(deps, input),
    update: (id, input) => updateAgent(deps, id, input),
    delete: (id, commit) =>
      deleteOneAtATime(id, () => deleteAgent(deps, deletionHooks, id, commit)),
    ensureTaube: () => ensureTaube(deps),
    onDelete(hook) {
      deletionHooks.push(hook);
    },
  };
}
