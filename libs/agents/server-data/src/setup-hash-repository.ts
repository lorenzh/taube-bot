import type { SetupKind } from '@taube-bot/agents/contracts';
import type { Database } from '@taube-bot/platform/db';
import type { AgentId } from '@taube-bot/shared/contracts';
import { eq } from 'drizzle-orm';
import { agentSetupHashes } from './setup-hashes.schema';

export type StoredSetupHashes = Readonly<Record<SetupKind, string | null>>;

const NONE: StoredSetupHashes = { global: null, agent: null };

const COLUMN = { global: 'globalHash', agent: 'agentHash' } as const;

export interface SetupHashRepository {
  find(id: AgentId): StoredSetupHashes;
  save(id: AgentId, kind: SetupKind, hash: string): void;
}

export function createSetupHashRepository(db: Database): SetupHashRepository {
  return {
    find(id) {
      const row = db.select().from(agentSetupHashes).where(eq(agentSetupHashes.agentId, id)).get();
      return row === undefined ? NONE : { global: row.globalHash, agent: row.agentHash };
    },
    save(id, kind, hash) {
      const value = { [COLUMN[kind]]: hash };
      db.insert(agentSetupHashes)
        .values({ agentId: id, ...value })
        .onConflictDoUpdate({ target: agentSetupHashes.agentId, set: value })
        .run();
    },
  };
}
