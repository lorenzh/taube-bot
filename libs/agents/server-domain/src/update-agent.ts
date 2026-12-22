import { renderWorkspaceInstructions } from './instructions/render-workspace';
import { AGENTS_ERROR, type Agent, type UpdateAgentInput } from '@taube-bot/agents/contracts';
import type { AgentChanges, AgentRow } from '@taube-bot/agents/server-data';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import type { AgentsDependencies } from './agents-dependencies';
import { toAgent } from './to-agent';

export type UpdateAgentError =
  | typeof AGENTS_ERROR.notFound
  | typeof AGENTS_ERROR.turnRunning
  | typeof AGENTS_ERROR.fileWriteFailed;

/** Fields the input sets that are not columns: `backendChanges` and the setup file handle them. */
const NOT_COLUMNS = new Set(['backend', 'setupScript']);

/**
 * Model and effort IDs come from the probe of one backend (spec §9.1, E70), so a new backend
 * drops them unless the same change picks new ones.
 */
function backendChanges(current: AgentRow, input: UpdateAgentInput): AgentChanges {
  if (input.backend === undefined || input.backend === current.backend) return {};
  return { backend: input.backend, model: null, effort: null };
}

/** The column fields the input sets, without the backend. */
function otherChanges(input: UpdateAgentInput): AgentChanges {
  return Object.fromEntries(
    Object.entries(input).filter(([key, value]) => !NOT_COLUMNS.has(key) && value !== undefined),
  ) as AgentChanges;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Writes `/workspace/setup.sh` when the input sets it; false when that fails. */
function writeSetupScript(deps: AgentsDependencies, id: AgentId, input: UpdateAgentInput): boolean {
  if (input.setupScript === undefined) return true;
  try {
    deps.setupScripts.write(id, input.setupScript);
    return true;
  } catch (error) {
    deps.logger.error('writing setup.sh failed', { agentId: id, cause: messageOf(error) });
    return false;
  }
}

function sessionChanged(current: AgentRow, next: AgentRow): boolean {
  return (
    current.backend !== next.backend ||
    current.model !== next.model ||
    current.effort !== next.effort
  );
}

function refreshWorkspaceInstructions(
  deps: AgentsDependencies,
  current: AgentRow,
  next: AgentRow,
): boolean {
  if (deps.maxSessions === undefined) return true;
  if (current.workingMode === next.workingMode && current.instruction === next.instruction)
    return true;
  const instructions = renderWorkspaceInstructions({
    ...next,
    agentId: next.id,
    maxSessions: deps.maxSessions,
  });
  return deps.instructionFiles.writeWorkspace(next.id, instructions).ok;
}

/**
 * Changes an agent. A rename changes only the display name: the ID, and with it the folders,
 * routines and vault assignments, stays (spec §9.1). Session settings cannot change during a turn.
 */
export function updateAgent(
  deps: AgentsDependencies,
  id: AgentId,
  input: UpdateAgentInput,
): Result<Agent, UpdateAgentError> {
  const current = deps.repository.find(id);
  if (current === undefined) return err(AGENTS_ERROR.notFound);
  const changes = {
    ...backendChanges(current, input),
    ...otherChanges(input),
    updatedAt: deps.clock.now().toISOString(),
  };
  const next = { ...current, ...changes };
  const reset = sessionChanged(current, next);
  if (reset && deps.isTurnRunning(id)) return err(AGENTS_ERROR.turnRunning);
  if (!writeSetupScript(deps, id, input)) return err(AGENTS_ERROR.fileWriteFailed);
  if (!refreshWorkspaceInstructions(deps, current, next)) return err(AGENTS_ERROR.fileWriteFailed);
  const updated = deps.repository.update(id, changes);
  if (updated === undefined) return err(AGENTS_ERROR.notFound);
  if (reset) deps.startNewSession?.(id);
  return ok(toAgent(deps, updated));
}
