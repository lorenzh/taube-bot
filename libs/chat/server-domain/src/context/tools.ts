import type {
  MemoryItem,
  MemoryTool,
  MemoryResult,
  SessionSummary,
} from '@taube-bot/chat/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { toolsEnabled, type Environment } from './selection';
import { available } from './jobs';
import { cutAtCodePoint } from '../turn/cut-text';

const missing: MemoryResult = { items: [], error: 'missing', nextOffset: null };
function item(scope: string, row: SessionSummary): MemoryItem[] {
  if (!row.text) return [];
  return [
    {
      id: -row.sessionId,
      scope,
      key: cutAtCodePoint(row.text.topic, 100),
      text: row.text.full,
      pinned: false,
      sourceId: row.text.sources[0] ?? null,
      version: row.version,
      createdAt: row.updatedAt,
      author: '@summary',
      status: 'active',
      archive: false,
      targetId: null,
      targetVersion: null,
    },
  ];
}
function visible(row: SessionSummary, blocked: (text: string, sources?: number[]) => boolean) {
  return (
    row.text &&
    !blocked(row.text.full, row.text.sources) &&
    !blocked(row.text.short) &&
    !blocked(row.text.topic)
  );
}

function archive(
  env: Environment,
  agent: string,
  q: Extract<MemoryTool, { action: 'search' }>,
  offset: number,
) {
  const rows =
    q.scope === 'global' || q.status === 'archived' ? [] : env.repo.search(agent, q, offset);
  const blocked = env.store.suppression(agent);
  // Keep the search cursor in sync with mixed search even on fully suppressed pages.
  return {
    items: rows
      .slice(0, 5)
      .filter((row) => visible(row, blocked))
      .flatMap((row) => item(agent, row)),
    nextOffset: rows.length > 5 ? offset + 5 : null,
    error: null,
  };
}
function search(
  env: Environment,
  agent: string,
  q: Extract<MemoryTool, { action: 'search' }>,
): MemoryResult {
  if (q.type === 'memory') return env.store.tool(agent, q);
  const offset = q.offset ?? 0;
  const summaries = archive(env, agent, q, offset);
  if (q.type === 'summary') return summaries;
  const facts = env.store.tool(agent, q);
  return {
    items: [...facts.items, ...summaries.items],
    nextOffset: facts.nextOffset ?? summaries.nextOffset,
    error: null,
  };
}
function execute(env: Environment, agent: string, input: MemoryTool): MemoryResult {
  if (input.action === 'search') return search(env, agent, input);
  if (input.action !== 'get' || (input.id > 0 && input.type !== 'summary'))
    return env.store.tool(agent, input);
  const id = Math.abs(input.id);
  if (input.type === 'memory' || !available(env.repo, agent, id)) return missing;
  const row = env.repo.latest(id);
  return row &&
    row.watermark === env.repo.watermark(id) &&
    visible(row, env.store.suppression(agent))
    ? { items: item(agent, row), nextOffset: null, error: null }
    : missing;
}
export interface Running {
  runningRequestId: string | null;
  runningSessionId?: number | null | undefined;
}
export function tool(
  env: Environment,
  agent: AgentId,
  input: MemoryTool,
  current?: Running,
): MemoryResult {
  const id = current?.runningSessionId;
  const request = current?.runningRequestId;
  if (!id || !request || !toolsEnabled(env.repo, agent, id) || !env.repo.message(id, request))
    return missing;
  const result = execute(env, agent, input);
  const view = env.repo.inspect(agent, id, request);
  if (view && view.tools.length < 100) {
    const hits = result.items.map((i) => '#' + i.id + ' v' + i.version);
    view.tools.push(env.now().toISOString() + ' ' + input.action + ' · ' + hits.join(', '));
    env.repo.update(view);
  }
  return result;
}
