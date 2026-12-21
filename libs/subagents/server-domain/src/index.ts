import type { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { openRecords, type RecordRow } from '@taube-bot/subagents/server-data';
import { scopeArgs, subagentScope } from '@taube-bot/platform/taube';
import type { Setup } from './ports';
import { Lifecycle } from './lifecycle';
import { start } from './watch';
export type { RecordRow, Setup };

const HISTORY_MS = 30 * 24 * 60 * 60 * 1000;
function summary(row: RecordRow, now: number) {
  const { id, parentId, requestId, title, target, model, effort, status, result, scope } = row;
  const durationMs = Math.max(
    0,
    (row.endedAt === null ? now : Date.parse(row.endedAt)) - Date.parse(row.startedAt),
  );
  return {
    id,
    parentId,
    requestId,
    title,
    target,
    model,
    effort,
    status,
    result,
    durationMs,
    scope: scopeArgs(subagentScope(scope)),
  };
}
export function openSubagents(options: Setup) {
  const records = openRecords(options.db);
  const live = new Map<AgentId, { cancel: AbortController; observer: Lifecycle }>();
  function connect(agent: AgentId) {
    if (live.has(agent)) return;
    const cancel = new AbortController();
    const observer = start({ ...options, agent, records, signal: cancel.signal });
    live.set(agent, { cancel, observer });
  }
  function disconnect(agent: AgentId, interrupt = true) {
    const watcher = live.get(agent);
    watcher?.cancel.abort();
    live.delete(agent);
    const observer =
      watcher?.observer ??
      new Lifecycle({ ...options, agent, records, signal: AbortSignal.abort() });
    observer.close(interrupt);
  }
  return {
    has: (agent: AgentId, id: TaubeSessionId) => records.get(agent, id) !== undefined,
    connect,
    disconnect,
    list(agent: AgentId, offset = 0) {
      const rows = records.page(agent, offset);
      live.get(agent)?.observer.views.show(rows);
      return rows;
    },
    header: (agent: AgentId, since: string) => header(records.header(agent, since)),
    summary: (agent: AgentId, status: string, offset = 0) =>
      summaries(records, { agent, status, offset }, options.clock.now()),
    async stop(agent: AgentId, id: TaubeSessionId) {
      const row = records.get(agent, id);
      if (!row) return false;
      return live.get(agent)?.observer.stop(row, 'user') ?? false;
    },
  };
}
export type Subagents = ReturnType<typeof openSubagents>;

function header(rows: Pick<RecordRow, 'id' | 'status' | 'endedAt'>[]) {
  if (!rows.length) return undefined;
  const count = rows.filter((row) => !row.endedAt).length;
  const sample = rows.slice(0, 9).map((row) => JSON.stringify([row.id, row.status]));
  return [
    'Sub-agents: ' + count + ' active, ' + (rows.length - count) + ' finished',
    ...sample,
  ].join('\n');
}

function summaries(
  records: ReturnType<typeof openRecords>,
  { agent, status, offset }: { agent: AgentId; status: string; offset: number },
  now: Date,
) {
  const since = new Date(now.getTime() - HISTORY_MS).toISOString();
  return records.page(agent, offset, status, since).map((row) => summary(row, now.getTime()));
}
