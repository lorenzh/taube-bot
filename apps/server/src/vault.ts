import type { AgentDeletionHook } from '@taube-bot/agents/server-domain';
import { createAgentRepository } from '@taube-bot/agents/server-data';
import {
  createQueryBundler,
  type AuditLog,
  type QueryBundler,
} from '@taube-bot/audit/server-domain';
import type { Database } from '@taube-bot/platform/db';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import {
  createVaultRoutes,
  createVaultUnavailableRoutes,
  VAULT_API_PATH,
} from '@taube-bot/vault/server-api';
import {
  loadVaultKey,
  openVault,
  openVaultCleanup,
  type VaultService,
} from '@taube-bot/vault/server-domain';
import type { Hono, MiddlewareHandler } from 'hono';

export { VAULT_API_PATH };

export interface VaultStart {
  readonly db: Database;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly audit: AuditLog;
  /** Folder holding `vault.key` (spec §3.1); Compose mounts it at `/run/secrets`. */
  readonly secretsDir: string;
  /** Session check in front of the routes. */
  readonly guard: MiddlewareHandler;
}

export interface StartedVault {
  readonly routes: Hono;
  /** `undefined` while `vault.key` is missing. */
  readonly service: VaultService | undefined;
  /** Collects `ta vault list/get` per turn; the agent API flushes it at turn end. */
  readonly queries: QueryBundler;
  /** Flushes a deleted agent's open bundles and withdraws its entries (spec §9.1). */
  readonly onAgentDeleted: AgentDeletionHook;
}

/**
 * Wires the vault. Without a usable `vault.key` the vault routes answer `vault.key-missing`;
 * deleting an agent still withdraws its assignments, which needs no key.
 */
export function startVault({
  db,
  clock,
  logger,
  audit,
  secretsDir,
  guard,
}: VaultStart): StartedVault {
  const key = loadVaultKey(secretsDir);
  const queries = createQueryBundler({ audit, clock, logger });
  if (!key.ok) {
    logger.error('vault unavailable', { code: key.code, secretsDir });
    const { onAgentDeleted } = openVaultCleanup({ db, audit, queries });
    const routes = createVaultUnavailableRoutes(guard);
    return { routes, service: undefined, queries, onAgentDeleted };
  }
  const agents = createAgentRepository(db);
  const service = openVault({
    db,
    cipher: key.value,
    audit,
    queries,
    clock,
    agentExists: (id) => agents.find(id) !== undefined,
  });
  logger.info('vault key loaded', { keyId: key.value.keyId });
  return {
    routes: createVaultRoutes({ vault: service.user, guard }),
    service,
    queries,
    onAgentDeleted: service.onAgentDeleted,
  };
}
