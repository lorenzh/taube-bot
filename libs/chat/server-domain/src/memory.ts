import { sensitive } from './context/provider';
import {
  MemoryItem,
  type MemoryCommand,
  type MemoryResult,
  type MemoryTool,
} from '@taube-bot/chat/contracts';
import { memoryRepository, type MemoryRepository } from '@taube-bot/chat/server-data';
import type { Database } from '@taube-bot/platform/db';

type Failure = NonNullable<MemoryResult['error']>;
type Proposal = Extract<MemoryTool, { action: 'propose' }>;
type Save = Extract<MemoryCommand, { action: 'save' }>;
const GLOBAL = '@global';
const OWNER = '@owner';
const PAGE = 25;
const TOOL_PAGE = 5;
const MAX_PENDING = 50;
const fail = (error: Failure): MemoryResult => ({ items: [], nextOffset: null, error });
function page(items: MemoryItem[], offset = 0, size = PAGE): MemoryResult {
  return {
    items: items.slice(0, size).map((m) => MemoryItem.parse(m)),
    error: null,
    nextOffset: items.length > size ? offset + size : null,
  };
}
function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
}
function includesFact(text: string, value: string) {
  if (!value) return false;
  let at = text.indexOf(value);
  while (at !== -1) {
    const before = text.slice(0, at);
    const after = text.slice(at + value.length);
    if (!/[\p{L}\p{M}\p{N}]$/u.test(before) && !/^[\p{L}\p{M}\p{N}]/u.test(after)) return true;
    at = text.indexOf(value, at + 1);
  }
  return false;
}
function superseded(repo: MemoryRepository, agent: string, summary: string) {
  const text = normalize(summary);
  const active = new Set<string>();
  const stale = new Set<string>();
  for (const fact of repo.factValues(agent)) {
    const value = normalize(fact.text);
    if (fact.current) active.add(value);
    else if (includesFact(text, value)) stale.add(value);
  }
  for (const value of stale) if (!active.has(value)) return true;
  return false;
}
function write(repo: MemoryRepository, item: MemoryItem) {
  if (sensitive(item.key + ': ' + item.text)) return fail('invalid');
  const normalized = normalize(item.key);
  if (item.status === 'active') {
    if (repo.conflict(item.scope, normalized, item.id)) return fail('conflict');
    if (item.pinned && !repo.pinFits(item)) return fail('limit');
  }
  return page([repo.write(item, normalized)]);
}
function fresh(input: Save): MemoryItem {
  return {
    id: input.id ?? 0,
    version: (input.version ?? 0) + 1,
    key: input.key,
    text: input.text,
    pinned: input.pinned,
    scope: input.scope,
    author: OWNER,
    status: 'active',
    archive: false,
    targetId: null,
    targetVersion: null,
    sourceId: input.sourceId ?? null,
    createdAt: new Date().toISOString(),
  };
}
function current(repo: MemoryRepository, scope: string, input: Proposal | Save) {
  const old = input.id ? repo.find(input.id) : undefined;
  if (input.id && (!old || old.scope !== scope || old.status === 'pending'))
    return { error: fail('missing') };
  if (old?.version !== input.version) return { error: fail('conflict') };
  return { old };
}
function save(repo: MemoryRepository, input: Save) {
  const { old, error } = current(repo, input.scope, input);
  if (error) return error;
  const next = fresh(input);
  if (input.sourceId === undefined) next.sourceId = old?.sourceId ?? null;
  if (next.sourceId !== null) {
    const author = repo.source(next.sourceId);
    if (!author || (next.scope !== GLOBAL && author !== next.scope)) return fail('invalid');
  }
  return write(repo, next);
}
function revise(repo: MemoryRepository, old: MemoryItem, previous: MemoryItem | undefined) {
  if (!previous) return fail('missing');
  return write(repo, {
    ...MemoryItem.parse(previous),
    createdAt: new Date().toISOString(),
    version: old.version + 1,
    author: OWNER,
  });
}
function accept(repo: MemoryRepository, proposal: MemoryItem) {
  const target = proposal.targetId ? repo.find(proposal.targetId) : undefined;
  if ((target?.version ?? null) !== proposal.targetVersion) return fail('conflict');
  const result = write(repo, {
    ...MemoryItem.parse(proposal),
    status: proposal.archive ? 'archived' : 'active',
    id: proposal.targetId ?? 0,
    version: (proposal.targetVersion ?? 0) + 1,
    targetId: null,
    targetVersion: null,
    archive: false,
    createdAt: new Date().toISOString(),
  });
  if (!result.error) repo.remove(proposal.id);
  return result;
}
function mutation(
  repo: MemoryRepository,
  input: Exclude<MemoryCommand, { action: 'save' | 'list' | 'history' }>,
  remove: (id: number) => void,
) {
  const current = repo.find(input.id);
  if (!current) return fail('missing');
  if (current.version !== input.version) return fail('conflict');
  if (input.action === 'delete') {
    remove(current.id);
    return page([]);
  }
  if (current.status === 'pending') {
    if (input.action === 'accept') return accept(repo, current);
    if (input.action === 'reject') {
      repo.remove(input.id);
      return page([]);
    }
    return fail('invalid');
  }
  if (input.action === 'restore') return revise(repo, current, repo.version(input.id, input.from));
  if (input.action === 'archive') return revise(repo, current, { ...current, status: 'archived' });
  return fail('invalid');
}
function command(repo: MemoryRepository, input: MemoryCommand, remove: (id: number) => void) {
  switch (input.action) {
    case 'list':
      return page(
        repo.search(
          {
            ...input,
            localOnly: (input.status ?? 'active') !== 'active',
            status: input.status ?? 'active',
          },
          PAGE + 1,
        ),
        input.offset,
      );
    case 'history':
      return page(repo.history(input.id, input.offset ?? 0, PAGE + 1), input.offset);
    case 'save':
      return save(repo, input);
    default:
      return mutation(repo, input, remove);
  }
}

function propose(repo: MemoryRepository, agent: string, input: Proposal) {
  if (repo.source(input.sourceId) !== agent) return fail('invalid');
  if (repo.pendingCount(agent) >= MAX_PENDING) return fail('limit');
  const scope = input.scope === 'global' ? GLOBAL : agent;
  const { old, error } = current(repo, scope, input);
  if (error) return error;
  const next = fresh({
    action: 'save',
    scope,
    pinned: old?.pinned ?? false,
    key: input.key,
    text: input.text,
    sourceId: input.sourceId,
  });
  return write(repo, {
    ...next,
    status: 'pending',
    author: agent,
    archive: input.archive ?? false,
    targetId: input.id ?? null,
    targetVersion: input.version ?? null,
  });
}
function tool(repo: MemoryRepository, agent: string, input: MemoryTool) {
  if (input.action === 'propose') return propose(repo, agent, input);
  if (input.action === 'search') {
    const scope = input.scope === 'global' ? GLOBAL : agent;
    return page(
      repo.search(
        {
          ...input,
          scope,
          status: input.status ?? 'active',
          localOnly: !!input.scope,
          effective: !input.scope && input.status !== 'archived',
        },
        TOOL_PAGE + 1,
      ),
      input.offset,
      TOOL_PAGE,
    );
  }
  return lookup(repo, agent, input);
}
function lookup(
  repo: MemoryRepository,
  agent: string,
  input: Extract<MemoryTool, { action: 'get' | 'history' }>,
) {
  const row = repo.find(input.id);
  if (!row || row.status === 'pending' || (row.scope !== agent && row.scope !== GLOBAL))
    return fail('missing');
  if (input.action === 'get') return page([row]);
  return page(repo.history(input.id, input.offset ?? 0, TOOL_PAGE + 1), input.offset, TOOL_PAGE);
}

// Shared facts may cite a private chat. Only the owner and source agent see its message id.
function scopedResult(repo: MemoryRepository, agent: string, input: MemoryTool) {
  const result = tool(repo, agent, input);
  for (const item of result.items) {
    if (item.sourceId !== null && repo.source(item.sourceId) !== agent) item.sourceId = null;
  }
  return result;
}

export function openMemoryStore(db: Database, onDelete?: (id: number) => void) {
  const repo = memoryRepository(db);
  const remove = (id: number) => {
    repo.remove(id);
    onDelete?.(id);
  };
  return {
    superseded: (agent: string, summary: string) => superseded(repo, agent, summary),
    command: (input: MemoryCommand) => repo.transaction(() => command(repo, input, remove)),
    tool: (agent: string, input: MemoryTool) =>
      repo.transaction(() => scopedResult(repo, agent, input)),
    candidates(agent: string, query: string): MemoryItem[] {
      const filter = { scope: agent, status: 'active' as const, effective: true, anyTerm: true };
      const pinned = repo.search({ ...filter, pinned: true }, 400);
      const matches = query.trim() ? repo.search({ ...filter, query, pinned: false }, PAGE) : [];
      return [...pinned, ...matches].map((m) => MemoryItem.parse(m));
    },
    countForSession: repo.countForSession,
    removeSession: (agent: string, session: number, keepMemories: boolean) =>
      repo.transaction(() => {
        for (const item of repo.affected(agent, session)) {
          if (item.status === 'pending' || !keepMemories) remove(item.id);
        }
        if (keepMemories) repo.detach(agent, session);
      }),
  };
}
export type MemoryStore = ReturnType<typeof openMemoryStore>;
