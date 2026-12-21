import type { SessionRecord } from '@losoft/taube/contract';
import { dispatcherOf, subagentScope } from '@taube-bot/platform/taube';
import { TaubeSessionId, type AgentId } from '@taube-bot/shared/contracts';
import type { RecordRow } from '@taube-bot/subagents/server-data';

interface Parents {
  main: Set<string>;
  children: Set<string>;
  current: string | null;
}
export function parentOf(agent: AgentId, scope: string | null, parents: Parents) {
  const grandchild = scope !== null && parents.children.has(scope);
  if (scope === 'agent:' + agent) return { parentId: parents.current, grandchild: false };
  const known = scope !== null && (grandchild || parents.main.has(scope));
  return { parentId: known ? scope : null, grandchild };
}
export function describePrompt(text: string, request: string | null) {
  const prompt = text.slice(0, 4000);
  const line = prompt.split(/\r?\n/, 1)[0] ?? '';
  const title = /^(?:Title|Titel):\s*(.+)/.exec(line)?.[1]?.trim() || request || line;
  return { prompt, title: title.slice(0, 60) };
}
export function family(agent: AgentId, records: SessionRecord[], rows: RecordRow[]) {
  const main = new Set<string>();
  const children = new Set(rows.map((r) => String(r.id)));
  for (const r of records) {
    if (r.dispatcher === dispatcherOf(agent)) main.add(r.id);
    else children.add(r.id);
  }
  return { main, children };
}
export function running(status: string) {
  return status === 'running' || status === 'queued';
}
export function fromRecord(
  agentId: AgentId,
  r: SessionRecord,
  parents: Parents,
  chatSessionId: number | null,
): RecordRow {
  const { requested, confirmed } = r.selection;
  return {
    agentId,
    id: TaubeSessionId.parse(r.id),
    scope: r.dispatcher,
    ...parentOf(agentId, r.dispatcher, parents),
    chatSessionId,
    target: r.target,
    model: confirmed.model ?? requested.model,
    effort: confirmed.effort ?? requested.effort,
    requestId: r.requestId ?? null,
    title: (r.requestId ?? r.id).slice(0, 60),
    prompt: null,
    lastEvent: r.status,
    status: r.status,
    startedAt: r.startedAt,
    endedAt: r.finishedAt,
    result: null,
    reason: null,
  };
}

export const scoped = (row: RecordRow) => ({
  agentId: row.agentId,
  sessionId: row.id,
  scope: subagentScope(row.scope),
});
