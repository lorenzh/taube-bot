import type { TurnDelta } from '@losoft/taube/contract';
import type { Timer } from '@taube-bot/platform/server-kit';
import type { RecordRow } from '@taube-bot/subagents/server-data';
import type { Context } from './ports';
import { scoped } from './record';

const EVENT_LENGTH = 120;
const VIEW_LEASE_MS = 15000;
const MAX_STREAMS = 4;
const lastLine = (text: string) =>
  text
    .trimEnd()
    .split(/[\r\n]/)
    .at(-1)
    ?.slice(0, EVENT_LENGTH);
export function eventLine(previous: string, delta: TurnDelta) {
  if (delta.type === 'snapshot') return lastLine(delta.turns.at(-1)?.response ?? '');
  if (delta.type === 'text') return lastLine(previous + delta.responseAppend);
  if (delta.type === 'event' && delta.event.type === 'tool') {
    const kind = delta.event.kind;
    return typeof kind === 'string' && /^[a-z_]{1,32}$/.test(kind) ? 'Tool: ' + kind : 'Tool';
  }
  return undefined;
}

async function follow(ctx: Context, row: RecordRow, signal: AbortSignal) {
  const stream = await ctx.taube.watchDeltas(scoped(row), signal);
  if (!stream.ok) return;
  let line = '';
  for await (const item of stream.value.items) {
    if (signal.aborted || item.type !== 'value') return;
    const event = eventLine(line, item.value);
    if (!event || event === line) continue;
    const current = ctx.records.get(row.agentId, row.id);
    if (!current || current.endedAt !== null) return;
    line = event;
    ctx.records.save({ ...current, lastEvent: line });
  }
}

/** A visible list renews its lease on refresh. Multiple views share each stream. */
export function createViews(ctx: Context) {
  const leases = new Map<string, Timer>();
  const sessions = new Map<string, AbortController>();
  const stop = (id: string) => {
    leases.get(id)?.cancel();
    leases.delete(id);
    sessions.get(id)?.abort();
    sessions.delete(id);
  };
  function close() {
    for (const id of sessions.keys()) stop(id);
  }
  function show(rows: RecordRow[]) {
    for (const row of rows) {
      if (row.endedAt !== null) continue;
      if (!sessions.has(row.id) && sessions.size >= MAX_STREAMS) continue;
      leases.get(row.id)?.cancel();
      leases.set(
        row.id,
        ctx.clock.setTimer(() => stop(row.id), VIEW_LEASE_MS),
      );
      if (sessions.has(row.id)) continue;
      const cancel = new AbortController();
      sessions.set(row.id, cancel);
      void follow(ctx, row, AbortSignal.any([ctx.signal, cancel.signal]))
        .catch(() => ctx.logger.warn('subagent event stream failed', { agentId: ctx.agent }))
        .finally(() => {
          if (sessions.get(row.id) === cancel) stop(row.id);
        });
    }
  }
  return { show, stop, close };
}
