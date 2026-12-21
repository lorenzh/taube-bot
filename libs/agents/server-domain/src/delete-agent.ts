import { AGENTS_ERROR, TAUBE_AGENT_ID } from '@taube-bot/agents/contracts';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import type { AgentDeletionHook, AgentsDependencies } from './agents-dependencies';

export type DeleteAgentError =
  | typeof AGENTS_ERROR.notFound
  | typeof AGENTS_ERROR.taubeUndeletable
  | typeof AGENTS_ERROR.deleteFailed;

export interface DeletedAgent {
  /** `DATA/trash/<id>-<UTC time>`, holding `workspace/` and `home/` (spec §3.1). */
  readonly trashFolder: string;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Runs every hook, also after one fails, and tells whether all of them succeeded. */
async function runHooks(
  { logger }: AgentsDependencies,
  hooks: readonly AgentDeletionHook[],
  id: AgentId,
): Promise<boolean> {
  let succeeded = true;
  for (const hook of hooks) {
    try {
      await hook(id);
    } catch (error) {
      succeeded = false;
      logger.error('agent cleanup failed', { agentId: id, cause: messageOf(error) });
    }
  }
  return succeeded;
}

function moveToTrash({ folders, clock, logger }: AgentsDependencies, id: AgentId) {
  try {
    return folders.moveToTrash(id, clock.now());
  } catch (error) {
    logger.error('moving agent folders to the trash failed', {
      agentId: id,
      cause: messageOf(error),
    });
    return undefined;
  }
}

/**
 * Deletes an agent (spec §9.1): the registered hooks clean up first (container, routines,
 * token, vault), then workspace and home go to the trash and the record goes. Chats and
 * the audit keep the ID, which is therefore never given out again. Taube cannot be deleted. When a step fails the record stays, so
 * the user can retry; hooks must therefore be idempotent. The service runs one delete per
 * agent at a time.
 */
export async function deleteAgent(
  deps: AgentsDependencies,
  hooks: readonly AgentDeletionHook[],
  id: AgentId,
  commit?: () => void,
): Promise<Result<DeletedAgent, DeleteAgentError>> {
  if (id === TAUBE_AGENT_ID) return err(AGENTS_ERROR.taubeUndeletable);
  if (deps.repository.find(id) === undefined) return err(AGENTS_ERROR.notFound);
  if (!(await runHooks(deps, hooks, id))) return err(AGENTS_ERROR.deleteFailed);
  const trashFolder = moveToTrash(deps, id);
  if (trashFolder === undefined) return err(AGENTS_ERROR.deleteFailed);
  deps.repository.remove(id, deps.clock.now().toISOString(), commit);
  return ok({ trashFolder });
}
