// Test helpers for the vault and the projects that use it (vault run, routes). Synthetic
// data only; a spec imports them through `@taube-bot/vault/server-domain/testing`.
import {
  createQueryBundler,
  openAuditLog,
  type AuditLog,
  type QueryBundler,
  type TurnKey,
} from '@taube-bot/audit/server-domain';
import { openMemoryDatabase, type Database } from '@taube-bot/platform/db';
import { createLogger, createManualClock, type ManualClock } from '@taube-bot/platform/server-kit';
import { AgentId, TaubeSessionId, type VaultEntryId } from '@taube-bot/shared/contracts';
import type { UserCreateEntryInput } from '@taube-bot/vault/contracts';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';
import { createVaultCipher, type VaultCipher } from '../crypto/vault-cipher';
import { openVault, type VaultService } from '../open-vault';

const MIGRATIONS = join(import.meta.dir, '../../../../../migrations');

export const TEST_START = new Date('2026-03-01T10:00:00.000Z');
export const TEST_KEY = Buffer.alloc(32, 7);
export const RESEARCH = AgentId.parse('research');
export const MAIL = AgentId.parse('mail');
/** A unique value that must never show up outside the process `vault run` starts. */
export const CANARY = 'synthetic-canary-7c41e2b9';

export interface TestVault {
  readonly vault: VaultService;
  readonly audit: AuditLog;
  readonly queries: QueryBundler;
  readonly db: Database;
  readonly clock: ManualClock;
  readonly cipher: VaultCipher;
  /** Agents that exist; the vault assigns only to these. */
  readonly agents: Set<AgentId>;
}

/** A vault on a migrated in-memory database with the agents `research` and `mail`. */
export function createTestVault(key: Uint8Array = TEST_KEY, db = migratedDatabase()): TestVault {
  const clock = createManualClock(TEST_START);
  const audit = openAuditLog({ db, clock });
  const logger = createLogger({ level: 'error', clock, write: () => undefined });
  const queries = createQueryBundler({ audit, clock, logger });
  const cipher = createVaultCipher(key);
  const agents = new Set([RESEARCH, MAIL]);
  const agentExists = (id: AgentId) => agents.has(id);
  const vault = openVault({ db, cipher, audit, queries, clock, agentExists });
  return { vault, audit, queries, db, clock, cipher, agents };
}

export function migratedDatabase(): Database {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: MIGRATIONS });
  return db;
}

/** A turn of an agent, as the agent API names it. */
export function turnOf(agentId: AgentId, turnId = 'turn-1'): TurnKey {
  return { agentId, taubeSessionId: TaubeSessionId.parse(`session-${agentId}`), turnId };
}

/** A GitHub entry as the user creates it in the app. */
export function githubEntry(overrides: Partial<UserCreateEntryInput> = {}): UserCreateEntryInput {
  return {
    name: 'github',
    description: 'Pull requests of the synthetic repo',
    type: 'cli-token',
    host: 'github.com',
    programs: ['gh', 'git'],
    openFields: { user: 'synthetic-user' },
    secretFields: ['pat'],
    outputMode: 'masked',
    confirmInterpreters: false,
    ...overrides,
  };
}

/** Whether any row of any table holds `text`, in a text column or as bytes in a blob. */
export function databaseContains(db: Database, text: string): boolean {
  const tables = db.$client
    .query<{ name: string }, []>("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all();
  const needle = Buffer.from(text, 'utf8');
  return tables.some(({ name }) =>
    db.$client
      .query<Record<string, unknown>, []>(`SELECT * FROM "${name}"`)
      .all()
      .some((row) => Object.values(row).some((value) => cellContains(value, needle))),
  );
}

function cellContains(value: unknown, needle: Buffer): boolean {
  if (value instanceof Uint8Array) return Buffer.from(value).includes(needle);
  return typeof value === 'string' && value.includes(needle.toString('utf8'));
}

/** Sets values as the app does: with the `rulesHash` of the entry it just read. */
export function setValuesAsApp(
  vault: VaultService,
  id: VaultEntryId,
  values: Record<string, string>,
): ReturnType<VaultService['user']['setValues']> {
  const entry = vault.user.get(id);
  return entry.ok ? vault.user.setValues(id, { rulesHash: entry.value.rulesHash, values }) : entry;
}
