import { AGENTS_ERROR, type Agent, type UpdateAgentInput } from '@taube-bot/agents/contracts';
import type { AgentChanges, AgentRow } from '@taube-bot/agents/server-data';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import type { AgentsDependencies } from './agents-dependencies';

export type UpdateAgentError = typeof AGENTS_ERROR.notFound | typeof AGENTS_ERROR.turnRunning;

/**
 * Model and effort IDs come from the probe of one backend (spec §9.1, E70), so a new backend
 * drops them unless the same change picks new ones.
 */
function backendChanges(current: AgentRow, input: UpdateAgentInput): AgentChanges {
  if (input.backend === undefined || input.backend === current.backend) return {};
  return { backend: input.backend, model: null, effort: null };
}

/** The fields the input sets, without the backend, which `backendChanges` handles. */
function otherChanges(input: UpdateAgentInput): AgentChanges {
  return Object.fromEntries(
    Object.entries(input).filter(([key, value]) => key !== 'backend' && value !== undefined),
  ) as AgentChanges;
}

/**
 * Changes an agent. A rename changes only the display name: the ID, and with it the folders,
 * routines and vault assignments, stays (spec §9.1). The backend cannot change during a turn.
 */
export function updateAgent(
  deps: AgentsDependencies,
  id: AgentId,
  input: UpdateAgentInput,
): Result<Agent, UpdateAgentError> {
  const current = deps.repository.find(id);
  if (current === undefined) return err(AGENTS_ERROR.notFound);
  const backend = backendChanges(current, input);
  if (backend.backend !== undefined && deps.isTurnRunning(id)) {
    return err(AGENTS_ERROR.turnRunning);
  }
  const changes = { ...backend, ...otherChanges(input), updatedAt: deps.clock.now().toISOString() };
  const updated = deps.repository.update(id, changes);
  return updated === undefined ? err(AGENTS_ERROR.notFound) : ok(updated);
}
