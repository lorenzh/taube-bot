import type { VaultListResult } from '@taube-bot/agent-api/contracts';
import type { TurnKey } from '@taube-bot/audit/server-domain';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import {
  VAULT_ERROR,
  type AgentCreateEntryInput,
  type AgentUpdateEntryInput,
  type AgentVaultEntry,
  type VaultErrorCode,
} from '@taube-bot/vault/contracts';
import type { AgentApiDependencies } from './agent-api-dependencies';
import { turnOf } from './turn-of';

type Answer<Value> = Result<Value, VaultErrorCode>;

export interface AgentVaultApi {
  list(agentId: AgentId): Answer<VaultListResult>;
  get(agentId: AgentId, name: string): Answer<AgentVaultEntry>;
  create(agentId: AgentId, input: AgentCreateEntryInput): Answer<AgentVaultEntry>;
  update(agentId: AgentId, name: string, input: AgentUpdateEntryInput): Answer<AgentVaultEntry>;
}

/**
 * `ta vault list|get|create|update` on the vault's agent commands. Each call names the
 * turn the server runs for the agent (`turnOf`), so the vault audit bundles the calls of one
 * turn. Without a vault key every call is `vault.key-missing`.
 */
export function createAgentVaultApi({
  vault,
  queue,
}: Pick<AgentApiDependencies, 'vault' | 'queue'>): AgentVaultApi {
  const withVault = <Value>(
    agentId: AgentId,
    call: (commands: NonNullable<typeof vault>, turn: TurnKey) => Answer<Value>,
  ): Answer<Value> =>
    vault === undefined ? err(VAULT_ERROR.keyMissing) : call(vault, turnOf(queue, agentId));
  return {
    list: (agentId) => withVault(agentId, (commands, turn) => ok({ entries: commands.list(turn) })),
    get: (agentId, name) => withVault(agentId, (commands, turn) => commands.get(turn, name)),
    create: (agentId, input) =>
      withVault(agentId, (commands, turn) => commands.create(turn, input)),
    update: (agentId, name, input) =>
      withVault(agentId, (commands, turn) => commands.update(turn, name, input)),
  };
}
