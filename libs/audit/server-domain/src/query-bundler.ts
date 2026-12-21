import {
  AUDIT_EVENT_TYPE,
  AUDIT_LIMITS,
  type AuditLink,
  type VaultQuery,
  type VaultRefusal,
} from '@taube-bot/audit/contracts';
import type { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import type { AuditLog } from './audit-log';

/** One turn of one agent; its `ta vault` calls become bundled events (spec §6). */
export interface TurnKey {
  readonly agentId: AgentId;
  readonly taubeSessionId: TaubeSessionId;
  readonly turnId: string;
}

export interface QueryBundler {
  /** Remembers a `ta vault list` or `ta vault get` call of a turn. */
  record(turn: TurnKey, query: VaultQuery): void;
  /** Remembers a refused `ta vault get/create/update`; identical refusals only count up. */
  refuse(turn: TurnKey, refusal: VaultRefusal): void;
  /**
   * At the end of a turn: writes its calls as "queried" events and its refusals as "refused"
   * events, each only if there were any and at most 256 items per event, none cut.
   */
  flush(turn: TurnKey, link: AuditLink | null): void;
}

type CountedRefusal = VaultRefusal & { count: number };

interface OpenTurn {
  readonly queries: VaultQuery[];
  readonly refusals: Map<string, CountedRefusal>;
}

const keyOf = ({ agentId, taubeSessionId, turnId }: TurnKey): string =>
  JSON.stringify([agentId, taubeSessionId, turnId]);

const refusalKey = ({ command, name, entryId, reason }: VaultRefusal): string =>
  JSON.stringify([command, name, entryId, reason]);

function chunks<Item>(items: readonly Item[]): Item[][] {
  const parts: Item[][] = [];
  for (let start = 0; start < items.length; start += AUDIT_LIMITS.listItems) {
    parts.push(items.slice(start, start + AUDIT_LIMITS.listItems));
  }
  return parts;
}

/** Calls are kept in memory until the turn ends; a server restart loses open bundles. */
export function createQueryBundler(audit: Pick<AuditLog, 'append'>): QueryBundler {
  const open = new Map<string, OpenTurn>();
  const turnOf = (turn: TurnKey): OpenTurn => {
    const existing = open.get(keyOf(turn));
    if (existing !== undefined) return existing;
    const created: OpenTurn = { queries: [], refusals: new Map() };
    open.set(keyOf(turn), created);
    return created;
  };
  return {
    record(turn, query) {
      turnOf(turn).queries.push(query);
    },
    refuse(turn, refusal) {
      const { refusals } = turnOf(turn);
      const key = refusalKey(refusal);
      const seen = refusals.get(key);
      refusals.set(key, { ...refusal, count: (seen?.count ?? 0) + 1 });
    },
    flush(turn, link) {
      const bundle = open.get(keyOf(turn));
      open.delete(keyOf(turn));
      if (bundle === undefined) return;
      for (const queries of chunks(bundle.queries)) appendQueries(audit, turn, link, queries);
      for (const refusals of chunks([...bundle.refusals.values()])) {
        appendRefusals(audit, turn, link, refusals);
      }
    },
  };
}

function turnFields(turn: TurnKey, link: AuditLink | null) {
  const { agentId, taubeSessionId } = turn;
  return { actor: agentId, agentId, vaultEntryId: null, taubeSessionId, link };
}

function appendQueries(
  audit: Pick<AuditLog, 'append'>,
  turn: TurnKey,
  link: AuditLink | null,
  queries: VaultQuery[],
): void {
  audit.append({
    ...turnFields(turn, link),
    type: AUDIT_EVENT_TYPE.queried,
    payload: { turnId: turn.turnId, queries },
  });
}

function appendRefusals(
  audit: Pick<AuditLog, 'append'>,
  turn: TurnKey,
  link: AuditLink | null,
  refusals: CountedRefusal[],
): void {
  audit.append({
    ...turnFields(turn, link),
    type: AUDIT_EVENT_TYPE.refused,
    payload: { turnId: turn.turnId, refusals },
  });
}
