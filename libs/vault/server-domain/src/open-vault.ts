import type { TurnKey } from '@taube-bot/audit/server-domain';
import type { Database } from '@taube-bot/platform/db';
import type { AgentId, Result, VaultEntryId } from '@taube-bot/shared/contracts';
import type {
  AgentCreateEntryInput,
  AgentUpdateEntryInput,
  AgentVaultEntry,
  SetValuesInput,
  UserCreateEntryInput,
  UserUpdateEntryInput,
  VAULT_ERROR,
  VaultEntry,
  VaultErrorCode,
} from '@taube-bot/vault/contracts';
import { createVaultRepository } from '@taube-bot/vault/server-data';
import { createByAgent, getForAgent, listForAgent, updateByAgent } from './commands/agent-commands';
import { assignEntry, revokeEntry, withdrawAgent } from './commands/assignments';
import { setValues } from './commands/set-values';
import { createByUser, deleteEntry, rejectRequest, updateByUser } from './commands/user-commands';
import { viewOf } from './commands/write-entry';
import { entryViews } from './entry-view';
import { releaseSecrets, type ReleasedSecret, type ReleaseError, type SecretRef } from './release';
import type { VaultDependencies } from './vault-dependencies';

type NotFound = typeof VAULT_ERROR.notFound;

/** What the app's routes call; only the logged-in user reaches them (spec §1.1). */
export interface VaultUserCommands {
  list(): VaultEntry[];
  get(id: VaultEntryId): Result<VaultEntry, NotFound>;
  create(input: UserCreateEntryInput): Result<VaultEntry, VaultErrorCode>;
  update(id: VaultEntryId, input: UserUpdateEntryInput): Result<VaultEntry, VaultErrorCode>;
  /** The only way a secret value enters the vault (spec §5.1 rule 3). */
  setValues(id: VaultEntryId, input: SetValuesInput): Result<VaultEntry, VaultErrorCode>;
  reject(id: VaultEntryId): Result<VaultEntry, VaultErrorCode>;
  assign(id: VaultEntryId, agentId: AgentId): Result<VaultEntry, VaultErrorCode>;
  revoke(id: VaultEntryId, agentId: AgentId): Result<VaultEntry, NotFound>;
  delete(id: VaultEntryId): Result<void, NotFound>;
}

/** What the agent API calls for `ta vault …` (spec §4.2); every call names the agent's turn. */
export interface VaultAgentCommands {
  list(turn: TurnKey): AgentVaultEntry[];
  get(
    turn: TurnKey,
    name: string,
  ): Result<AgentVaultEntry, NotFound | typeof VAULT_ERROR.agentNotFound>;
  create(turn: TurnKey, input: AgentCreateEntryInput): Result<AgentVaultEntry, VaultErrorCode>;
  update(
    turn: TurnKey,
    name: string,
    input: AgentUpdateEntryInput,
  ): Result<AgentVaultEntry, VaultErrorCode>;
}

export interface VaultService {
  readonly user: VaultUserCommands;
  readonly agent: VaultAgentCommands;
  /**
   * For `vault run` only: decrypts the named values of an assigned, set entry. Call it
   * immediately before `exec`, so the assignment is checked at that moment.
   */
  release<Ref extends SecretRef>(
    agentId: AgentId,
    refs: readonly Ref[],
  ): Result<ReleasedSecret<Ref>[], ReleaseError>;
  /** Register with the agents domain's `onDelete` (spec §9.1). */
  onAgentDeleted(agentId: AgentId): void;
}

export interface OpenVaultOptions extends Omit<VaultDependencies, 'repository'> {
  /** A migrated database; the audit must write to the same one, so both share a transaction. */
  readonly db: Database;
}

function userCommands(deps: VaultDependencies): VaultUserCommands {
  return {
    list: () => entryViews(deps),
    get: (id) => viewOf(deps, id),
    create: (input) => createByUser(deps, input),
    update: (id, input) => updateByUser(deps, id, input),
    setValues: (id, input) => setValues(deps, id, input),
    reject: (id) => rejectRequest(deps, id),
    assign: (id, agentId) => assignEntry(deps, id, agentId),
    revoke: (id, agentId) => revokeEntry(deps, id, agentId),
    delete: (id) => deleteEntry(deps, id),
  };
}

function agentCommands(deps: VaultDependencies): VaultAgentCommands {
  return {
    list: (turn) => listForAgent(deps, turn),
    get: (turn, name) => getForAgent(deps, turn, name),
    create: (turn, input) => createByAgent(deps, turn, input),
    update: (turn, name, input) => updateByAgent(deps, turn, name, input),
  };
}

/**
 * Only the cleanup after an agent was deleted (spec §9.1), which needs no vault key: the
 * server registers it while `vault.key` is missing, so no assignment outlives its agent.
 */
export function openVaultCleanup({
  db,
  audit,
  queries,
}: Pick<OpenVaultOptions, 'db' | 'audit' | 'queries'>): Pick<VaultService, 'onAgentDeleted'> {
  const deps = { repository: createVaultRepository(db), audit, queries };
  return { onAgentDeleted: (agentId) => onAgentDeleted(deps, agentId) };
}

/**
 * Writes the agent's open `ta vault` bundles first, so its calls are audited before its
 * assignments go; a bundle the audit refuses is logged by the bundler and does not stop that.
 */
function onAgentDeleted(
  deps: Pick<VaultDependencies, 'repository' | 'audit' | 'queries'>,
  agentId: AgentId,
): void {
  deps.queries.flushAgent(agentId);
  withdrawAgent(deps, agentId);
}

/** The vault (spec §5.1, §5.2, §5.4) on the server's database. */
export function openVault({ db, ...rest }: OpenVaultOptions): VaultService {
  const deps: VaultDependencies = { ...rest, repository: createVaultRepository(db) };
  return {
    user: userCommands(deps),
    agent: agentCommands(deps),
    release: (agentId, refs) => releaseSecrets(deps, agentId, refs),
    onAgentDeleted: (agentId) => onAgentDeleted(deps, agentId),
  };
}
