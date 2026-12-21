import { agentContainerName } from '@taube-bot/platform/launcher-contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { EffectEnv } from './effect-runner';

/**
 * The container part of deleting an agent (spec §8.2, §9.1): the start that runs ends, the
 * token is revoked, and the container is removed under the agent's mutex, after the start
 * task has settled. The launcher removes a running container too and counts a missing one
 * as removed, so a retry after a failure is safe.
 */
export async function removeContainer(env: EffectEnv, agentId: AgentId): Promise<void> {
  const { deps, contexts, tokens, tracker, stops, mutex } = env;
  contexts.abort(agentId);
  stops.takeFailed(agentId);
  tokens.revoke(agentId);
  tracker.serverStopped(agentId);
  const removed = await mutex.run(agentId, () => deps.launcher.remove(agentContainerName(agentId)));
  // Without a wait limit the mutex always runs the task.
  if (removed.ok && !removed.value.ok) {
    throw new Error(`removing the container failed: ${removed.value.code}`);
  }
  deps.repository.remove(agentId);
}
