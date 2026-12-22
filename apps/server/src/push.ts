import type { AgentsService } from '@taube-bot/agents/server-domain';
import type { PushNotify } from '@taube-bot/push/server-domain';
import type { AgentId, RequestId } from '@taube-bot/shared/contracts';
import type { FailureCause } from '@taube-bot/runtime/contracts';
import type { VaultService } from '@taube-bot/vault/server-domain';

export function agentNotifications(agents: Pick<AgentsService, 'get'>, notify: PushNotify) {
  return (
    agentId: AgentId,
    kind: 'finished' | 'vault' | 'loginExpired' | 'startFailed',
    cause?: FailureCause,
    requestId?: RequestId,
  ) => {
    const agent = agents.get(agentId);
    if (!agent.ok) return;
    const { name: agentName, backend } = agent.value;
    if (kind === 'loginExpired' || cause === 'login-missing')
      notify({ kind: 'loginExpired', agentId, agentName, backend });
    else if (kind === 'startFailed')
      notify({ kind, agentId, agentName, cause: cause ?? 'container' });
    else if (kind === 'finished' && requestId) notify({ kind, agentId, agentName, requestId });
    else notify({ kind, agentId, agentName });
  };
}
export function observedVault(
  vault: VaultService | undefined,
  onRequest: (id: AgentId) => void,
): VaultService['agent'] | undefined {
  if (!vault) return undefined;
  return {
    ...vault.agent,
    create(turn, input) {
      const result = vault.agent.create(turn, input);
      if (result.ok) onRequest(turn.agentId);
      return result;
    },
  };
}
