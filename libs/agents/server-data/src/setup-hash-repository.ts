import type { SetupKind } from '@taube-bot/agents/contracts';
import type { Database } from '@taube-bot/platform/db';
import type { AgentId } from '@taube-bot/shared/contracts';
import { eq } from 'drizzle-orm';
import { agents } from './agents.schema';
import { agentSetupHashes } from './setup-hashes.schema';

export type StoredSetupHashes = Readonly<Record<SetupKind, string | null>>;

const NONE: StoredSetupHashes = { global: null, agent: null };

const COLUMN = { global: 'globalHash', agent: 'agentHash' } as const;

export interface SetupHashRepository {
  find(id: AgentId): StoredSetupHashes;
  /** False when the agent no longer exists, for example deleted while its setup ran. */
  save(id: AgentId, kind: SetupKind, hash: string): boolean;
}

export function createSetupHashRepository(db: Database): SetupHashRepository {
  return {
    find(id) {
      const row = db.select().from(agentSetupHashes).where(eq(agentSetupHashes.agentId, id)).get();
      return row === undefined ? NONE : { global: row.globalHash, agent: row.agentHash };
    },
    save(id, kind, hash) {
      const value = { [COLUMN[kind]]: hash };
      return db.transaction((tx) => {
        if (
          tx.select({ id: agents.id }).from(agents).where(eq(agents.id, id)).get() === undefined
        ) {
          return false;
        }
        tx.insert(agentSetupHashes)
          .values({ agentId: id, ...value })
          .onConflictDoUpdate({ target: agentSetupHashes.agentId, set: value })
          .run();
        return true;
      });
    },
  };
}
