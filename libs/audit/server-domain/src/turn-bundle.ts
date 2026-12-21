import {
  AUDIT_EVENT_TYPE,
  AUDIT_LIMITS,
  type AuditLink,
  type VaultQuery,
  type VaultRefusal,
} from '@taube-bot/audit/contracts';
import type { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import type { AppendableEventInput } from './audit-log';

/** One turn of one agent; its `ta vault` calls become bundled events (spec §6). */
export interface TurnKey {
  readonly agentId: AgentId;
  /** `null` for calls made while no turn runs: they have no Taube session to name. */
  readonly taubeSessionId: TaubeSessionId | null;
  /** Derived by the server from the turn it runs; never taken from the agent's request. */
  readonly turnId: string;
}

type CountedRefusal = VaultRefusal & { count: number };

/** The calls of one open turn. Memory stays bounded however many calls an agent makes. */
export interface TurnBundle {
  readonly turn: TurnKey;
  readonly queries: VaultQuery[];
  /** Calls past `queries`' cap. */
  queryOverflow: number;
  readonly refusals: Map<string, CountedRefusal>;
  /** Refused calls whose kind of refusal came after the cap of distinct ones. */
  refusalOverflow: number;
  /** Milliseconds since the epoch of the last call; idle bundles are flushed. */
  lastUsedMs: number;
}

/** Items one bundle lists: as many as one event holds, so a turn writes one event of each. */
const ITEM_CAP = AUDIT_LIMITS.listItems;

export function newBundle(turn: TurnKey, nowMs: number): TurnBundle {
  const refusals = new Map<string, CountedRefusal>();
  return { turn, queries: [], queryOverflow: 0, refusals, refusalOverflow: 0, lastUsedMs: nowMs };
}

export function addQuery(bundle: TurnBundle, query: VaultQuery): void {
  if (bundle.queries.length < ITEM_CAP) bundle.queries.push(query);
  else bundle.queryOverflow += 1;
}

const refusalKey = ({ command, name, entryId, reason }: VaultRefusal): string =>
  JSON.stringify([command, name, entryId, reason]);

/** Identical refusals count up one item; a new kind past the cap only counts as overflow. */
export function addRefusal(bundle: TurnBundle, refusal: VaultRefusal): void {
  const key = refusalKey(refusal);
  const seen = bundle.refusals.get(key);
  if (seen !== undefined) seen.count += 1;
  else if (bundle.refusals.size < ITEM_CAP) bundle.refusals.set(key, { ...refusal, count: 1 });
  else bundle.refusalOverflow += 1;
}

const overflowOf = (count: number) => (count > 0 ? { overflow: count } : {});

/** The "queried" and "refused" events of a bundle, each only if it has calls. */
export function eventsOf(bundle: TurnBundle, link: AuditLink | null): AppendableEventInput[] {
  const { agentId, taubeSessionId, turnId } = bundle.turn;
  const common = { actor: agentId, agentId, vaultEntryId: null, taubeSessionId, link };
  const events: AppendableEventInput[] = [];
  if (bundle.queries.length > 0) {
    const payload = { turnId, queries: bundle.queries, ...overflowOf(bundle.queryOverflow) };
    events.push({ ...common, type: AUDIT_EVENT_TYPE.queried, payload });
  }
  if (bundle.refusals.size > 0) {
    const refusals = [...bundle.refusals.values()];
    const payload = { turnId, refusals, ...overflowOf(bundle.refusalOverflow) };
    events.push({ ...common, type: AUDIT_EVENT_TYPE.refused, payload });
  }
  return events;
}
