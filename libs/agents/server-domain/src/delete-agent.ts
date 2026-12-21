import { AGENTS_ERROR, TAUBE_AGENT_ID } from '@taube-bot/agents/contracts';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import type { AgentDeletionHook, AgentsDependencies } from './agents-dependencies';

export type DeleteAgentError = typeof AGENTS_ERROR.notFound | typeof AGENTS_ERROR.taubeUndeletable;

export interface DeletedAgent {
  /** `DATA/trash/<id>-<UTC time>`, holding `workspace/` and `home/` (spec §3.1). */
  readonly trashFolder: string;
}

/**
 * Deletes an agent (spec §9.1): the registered hooks clean up first (container, routines,
 * token, vault), then workspace and home go to the trash and the record goes. Chats and
 * the audit keep the ID. Taube cannot be deleted.
 */
export async function deleteAgent(
  deps: AgentsDependencies,
  hooks: readonly AgentDeletionHook[],
  id: AgentId,
): Promise<Result<DeletedAgent, DeleteAgentError>> {
  if (id === TAUBE_AGENT_ID) return err(AGENTS_ERROR.taubeUndeletable);
  if (deps.repository.find(id) === undefined) return err(AGENTS_ERROR.notFound);
  for (const hook of hooks) {
    await hook(id);
  }
  const trashFolder = deps.folders.moveToTrash(id, deps.clock.now());
  deps.repository.remove(id);
  return ok({ trashFolder });
}
