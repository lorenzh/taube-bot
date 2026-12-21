import type {
  AuditErrorCode,
  AuditLink,
  VaultQuery,
  VaultRefusal,
} from '@taube-bot/audit/contracts';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import { ok, type AgentId, type Err, type Result } from '@taube-bot/shared/contracts';
import type { AuditLog } from './audit-log';
import {
  addQuery,
  addRefusal,
  eventsOf,
  newBundle,
  type TurnBundle,
  type TurnKey,
} from './turn-bundle';

export type { TurnKey } from './turn-bundle';

/** Bounds of the open bundles; a bundle past them is flushed, never dropped. */
export const QUERY_BUNDLER_LIMITS = {
  /** Open turns of all agents together; a new one flushes the least recently used. */
  openTurns: 64,
  /** A turn without a call for this long is flushed at the next call. */
  idleMs: 2 * 60 * 60 * 1000,
} as const;

export interface QueryBundler {
  /** Remembers a `ta vault list` or `ta vault get` call of a turn. */
  record(turn: TurnKey, query: VaultQuery): void;
  /** Remembers a refused `ta vault get/create/update`; identical refusals only count up. */
  refuse(turn: TurnKey, refusal: VaultRefusal): void;
  /**
   * At the end of a turn: writes its calls as one "queried" event and its refusals as one
   * "refused" event, each only if there were any. A refused write is logged and returned.
   */
  flush(turn: TurnKey, link: AuditLink | null): Result<void, AuditErrorCode>;
  /** Flushes every open turn of an agent, without a link; for the agent's deletion. */
  flushAgent(agentId: AgentId): Result<void, AuditErrorCode>;
}

export interface QueryBundlerOptions {
  readonly audit: Pick<AuditLog, 'append'>;
  readonly clock: Clock;
  readonly logger: Logger;
}

const keyOf = ({ agentId, taubeSessionId, turnId }: TurnKey): string =>
  JSON.stringify([agentId, taubeSessionId, turnId]);

/**
 * Calls are kept in memory until the turn ends, it idles too long or more turns are open
 * than allowed; a server restart loses open bundles.
 */
export function createQueryBundler(options: QueryBundlerOptions): QueryBundler {
  // Kept in order of last use, so the first bundle is the one to evict or expire first.
  const open = new Map<string, TurnBundle>();
  const write = (key: string, link: AuditLink | null) => writeBundle(options, open, key, link);
  const bundleOf = (turn: TurnKey): TurnBundle => {
    const nowMs = options.clock.now().getTime();
    expireIdle(open, nowMs, write);
    const key = keyOf(turn);
    const bundle = open.get(key) ?? newBundle(turn, nowMs);
    open.delete(key);
    const oldest = open.keys().next();
    if (open.size >= QUERY_BUNDLER_LIMITS.openTurns && oldest.done !== true)
      write(oldest.value, null);
    bundle.lastUsedMs = nowMs;
    open.set(key, bundle);
    return bundle;
  };
  return {
    record: (turn, query) => addQuery(bundleOf(turn), query),
    refuse: (turn, refusal) => addRefusal(bundleOf(turn), refusal),
    flush: (turn, link) => write(keyOf(turn), link),
    flushAgent: (agentId) => {
      const keys = [...open].filter(([, bundle]) => bundle.turn.agentId === agentId);
      return firstFailure(keys.map(([key]) => write(key, null)));
    },
  };
}

function expireIdle(
  open: ReadonlyMap<string, TurnBundle>,
  nowMs: number,
  write: (key: string, link: AuditLink | null) => unknown,
): void {
  for (const [key, bundle] of [...open]) {
    if (nowMs - bundle.lastUsedMs < QUERY_BUNDLER_LIMITS.idleMs) return;
    write(key, null);
  }
}

/** Takes the bundle out and appends its events; a refused event is logged without payload. */
function writeBundle(
  { audit, logger }: QueryBundlerOptions,
  open: Map<string, TurnBundle>,
  key: string,
  link: AuditLink | null,
): Result<void, AuditErrorCode> {
  const bundle = open.get(key);
  open.delete(key);
  if (bundle === undefined) return ok(undefined);
  const results = eventsOf(bundle, link).map((event) => {
    const result = audit.append(event);
    if (!result.ok) {
      const { agentId, turnId } = bundle.turn;
      logger.error('audit bundle not written', {
        type: event.type,
        agentId,
        turnId,
        code: result.code,
      });
    }
    return result;
  });
  return firstFailure(results);
}

function firstFailure(
  results: readonly Result<unknown, AuditErrorCode>[],
): Result<void, AuditErrorCode> {
  return results.find((result): result is Err<AuditErrorCode> => !result.ok) ?? ok(undefined);
}
