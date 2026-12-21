import {
  AUDIT_EVENT_TYPE,
  AUDIT_LIMITS,
  type AuditLink,
  type VaultQuery,
} from '@taube-bot/audit/contracts';
import type { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import type { AuditLog } from './audit-log';

/** One turn of one agent; its `ta vault list/get` calls become one "queried" event (spec §6). */
export interface TurnKey {
  readonly agentId: AgentId;
  readonly taubeSessionId: TaubeSessionId;
  readonly turnId: string;
}

export interface QueryBundler {
  /** Remembers a `ta vault list` or `ta vault get` call of a turn. */
  record(turn: TurnKey, query: VaultQuery): void;
  /** At the end of a turn: writes the turn's calls as one event, if there were any. */
  flush(turn: TurnKey, link: AuditLink | null): void;
}

const keyOf = ({ agentId, taubeSessionId, turnId }: TurnKey): string =>
  JSON.stringify([agentId, taubeSessionId, turnId]);

/** Calls are kept in memory until the turn ends; a server restart loses open bundles. */
export function createQueryBundler(audit: Pick<AuditLog, 'append'>): QueryBundler {
  const open = new Map<string, VaultQuery[]>();
  return {
    record(turn, query) {
      const key = keyOf(turn);
      open.set(key, [...(open.get(key) ?? []), query]);
    },
    flush(turn, link) {
      const key = keyOf(turn);
      const queries = open.get(key);
      open.delete(key);
      if (queries === undefined) return;
      // A turn with more calls than one event holds writes several, none cut.
      for (let start = 0; start < queries.length; start += AUDIT_LIMITS.listItems) {
        appendBundle(audit, turn, link, queries.slice(start, start + AUDIT_LIMITS.listItems));
      }
    },
  };
}

function appendBundle(
  audit: Pick<AuditLog, 'append'>,
  turn: TurnKey,
  link: AuditLink | null,
  queries: VaultQuery[],
): void {
  audit.append({
    type: AUDIT_EVENT_TYPE.queried,
    actor: turn.agentId,
    agentId: turn.agentId,
    vaultEntryId: null,
    taubeSessionId: turn.taubeSessionId,
    link,
    payload: { turnId: turn.turnId, queries },
  });
}
