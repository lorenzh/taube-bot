import type { Database } from '@taube-bot/platform/db';
import type { AgentId, VaultEntryId } from '@taube-bot/shared/contracts';
import { and, asc, count, eq, gt, inArray } from 'drizzle-orm';
import {
  vaultAssignments,
  vaultEntries,
  vaultSecretFields,
  type VaultEntryRow,
  type VaultSecretFieldRow,
} from './vault.schema';

/** Fields a change may write; ID, creator and creation time never change. */
export type VaultEntryChanges = Partial<Omit<VaultEntryRow, 'id' | 'createdBy' | 'createdAt'>>;

/** A sealed value and the key that sealed it. */
export interface SealedValue {
  readonly sealed: Buffer;
  readonly keyId: string;
  readonly setAt: string;
}

/** Data access of the vault. It stores sealed values only; it never sees a plain one. */
export interface VaultRepository {
  /** Runs `work` in one transaction; a throw rolls back every write, the audit's included. */
  atomically<Value>(work: () => Value): Value;
  listEntries(ids?: readonly VaultEntryId[]): VaultEntryRow[];
  findEntry(id: VaultEntryId): VaultEntryRow | undefined;
  findEntryByName(name: string): VaultEntryRow | undefined;
  /** Inserts the entry with its secret fields, all without a value. */
  insertEntry(row: VaultEntryRow, secretFields: readonly string[]): void;
  updateEntry(id: VaultEntryId, changes: VaultEntryChanges): void;
  /** Deletes the entry with its sealed values and assignments. */
  deleteEntry(id: VaultEntryId): void;
  /** Secret fields of the given entries, in the order they were named. */
  secretFields(ids: readonly VaultEntryId[]): VaultSecretFieldRow[];
  storeValue(id: VaultEntryId, field: string, value: SealedValue): void;
  /** Agents per entry. */
  assignments(ids: readonly VaultEntryId[]): { entryId: VaultEntryId; agentId: AgentId }[];
  assignedEntryIds(agentId: AgentId): VaultEntryId[];
  /** `false` when the agent already had the entry. */
  assign(id: VaultEntryId, agentId: AgentId, at: string): boolean;
  /** `false` when the agent did not have the entry. */
  revoke(id: VaultEntryId, agentId: AgentId): boolean;
  /** Entries the agent created after `since`, deleted ones excluded. */
  countCreatedAfter(agentId: AgentId, since: string): number;
  /** Marks the entries the agent created as orphaned and returns their IDs. */
  markOrphaned(agentId: AgentId): VaultEntryId[];
}

export function createVaultRepository(db: Database): VaultRepository {
  return {
    atomically: (work) => db.transaction(() => work()),
    listEntries: (ids) =>
      db
        .select()
        .from(vaultEntries)
        .where(ids === undefined ? undefined : inArray(vaultEntries.id, [...ids]))
        .orderBy(asc(vaultEntries.name))
        .all(),
    findEntry: (id) => db.select().from(vaultEntries).where(eq(vaultEntries.id, id)).get(),
    findEntryByName: (name) =>
      db.select().from(vaultEntries).where(eq(vaultEntries.name, name)).get(),
    insertEntry(row, secretFields) {
      db.insert(vaultEntries).values(row).run();
      const fields = secretFields.map((name, position) => ({ entryId: row.id, name, position }));
      db.insert(vaultSecretFields).values(fields).run();
    },
    updateEntry(id, changes) {
      db.update(vaultEntries).set(changes).where(eq(vaultEntries.id, id)).run();
    },
    deleteEntry(id) {
      db.delete(vaultEntries).where(eq(vaultEntries.id, id)).run();
    },
    ...secretFieldAccess(db),
    ...assignmentAccess(db),
    ...creatorAccess(db),
  };
}

function secretFieldAccess(db: Database) {
  return {
    secretFields: (ids: readonly VaultEntryId[]) =>
      db
        .select()
        .from(vaultSecretFields)
        .where(inArray(vaultSecretFields.entryId, [...ids]))
        .orderBy(asc(vaultSecretFields.position))
        .all(),
    storeValue(id: VaultEntryId, field: string, { sealed, keyId, setAt }: SealedValue) {
      db.update(vaultSecretFields)
        .set({ sealed, keyId, setAt })
        .where(and(eq(vaultSecretFields.entryId, id), eq(vaultSecretFields.name, field)))
        .run();
    },
  };
}

function assignmentAccess(db: Database) {
  const ofAgent = (agentId: AgentId) => eq(vaultAssignments.agentId, agentId);
  return {
    assignments: (ids: readonly VaultEntryId[]) =>
      db
        .select({ entryId: vaultAssignments.entryId, agentId: vaultAssignments.agentId })
        .from(vaultAssignments)
        .where(inArray(vaultAssignments.entryId, [...ids]))
        .orderBy(asc(vaultAssignments.agentId))
        .all(),
    assignedEntryIds: (agentId: AgentId) =>
      db
        .select({ entryId: vaultAssignments.entryId })
        .from(vaultAssignments)
        .where(ofAgent(agentId))
        .all()
        .map(({ entryId }) => entryId),
    assign: (entryId: VaultEntryId, agentId: AgentId, assignedAt: string) =>
      db
        .insert(vaultAssignments)
        .values({ entryId, agentId, assignedAt })
        .onConflictDoNothing()
        .returning()
        .all().length > 0,
    revoke: (entryId: VaultEntryId, agentId: AgentId) =>
      db
        .delete(vaultAssignments)
        .where(and(eq(vaultAssignments.entryId, entryId), ofAgent(agentId)))
        .returning()
        .all().length > 0,
  };
}

function creatorAccess(db: Database) {
  return {
    countCreatedAfter: (agentId: AgentId, since: string) =>
      db
        .select({ created: count() })
        .from(vaultEntries)
        .where(and(eq(vaultEntries.createdBy, agentId), gt(vaultEntries.createdAt, since)))
        .get()?.created ?? 0,
    markOrphaned: (agentId: AgentId) =>
      db
        .update(vaultEntries)
        .set({ orphaned: true })
        .where(eq(vaultEntries.createdBy, agentId))
        .returning({ id: vaultEntries.id })
        .all()
        .map(({ id }) => id),
  };
}
