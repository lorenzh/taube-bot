import type { AuditLog, QueryBundler } from '@taube-bot/audit/server-domain';
import type { Clock } from '@taube-bot/platform/server-kit';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { VaultRepository } from '@taube-bot/vault/server-data';
import type { VaultCipher } from './crypto/vault-cipher';

/** What the vault's commands work with. */
export interface VaultDependencies {
  readonly repository: VaultRepository;
  readonly cipher: VaultCipher;
  /** Every creation, change and assignment is appended here in the same transaction. */
  readonly audit: Pick<AuditLog, 'append' | 'appendEntryChange'>;
  /** `ta vault list/get` calls, written as one "queried" event per turn (spec §6). */
  readonly queries: Pick<QueryBundler, 'record' | 'refuse' | 'flushAgent'>;
  readonly clock: Clock;
  /** Whether an agent exists; the agents domain answers it. */
  readonly agentExists: (id: AgentId) => boolean;
}
