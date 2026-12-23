import type { Database } from '@taube-bot/platform/db';
import type { MemoryItem } from '@taube-bot/chat/contracts';
import { sql, eq, and, desc, gte, lte, ne } from 'drizzle-orm';
import { searchTerms } from './search-terms';
import { memories as m } from './memory.schema';

export interface MemoryFilter {
  scope: string;
  status: MemoryItem['status'];
  query?: string | undefined;
  offset?: number | undefined;
  since?: string | undefined;
  until?: string | undefined;
  localOnly?: boolean;
  effective?: boolean;
  anyTerm?: boolean;
  pinned?: boolean;
}
function filter(input: MemoryFilter) {
  const local = eq(m.scope, input.scope);
  const scopes = input.localOnly ? local : sql`(${local} OR ${m.scope}='@global')`;
  const visible = sql`NOT EXISTS (SELECT 1 FROM memories other WHERE other.scope=${input.scope}
 AND other.status='active' AND other.normalized=${m.normalized} AND other.id!=${m.id})`;
  return and(
    scopes,
    eq(m.status, input.status),
    input.effective ? visible : undefined,
    input.since ? gte(m.createdAt, new Date(input.since).toISOString()) : undefined,
    input.until ? lte(m.createdAt, new Date(input.until).toISOString()) : undefined,
    input.pinned === undefined ? undefined : eq(m.pinned, input.pinned),
  );
}

export function searchMemories(db: Database, input: MemoryFilter, limit: number) {
  const { terms, query, exact } = searchTerms(input.query ?? '', input.anyTerm);
  if (!query && input.query?.trim()) return [];
  // Rank by cue coverage, exact title hits and recency. Corpus-wide BM25 scores would
  // let unrelated agents' private words influence the ordering.
  const matched = (terms: string) =>
    sql`(${m.id} IN (SELECT rowid FROM memory_search WHERE memory_search MATCH ${terms}))`;
  const ranking = query
    ? [
        ...(input.anyTerm && terms.length > 1
          ? [desc(sql.join(terms.map(matched), sql.raw(' + ')))]
          : []),
        desc(matched('key : (' + exact + ')')),
        desc(matched('key : (' + query + ')')),
        desc(matched(exact)),
      ]
    : [];
  return db
    .select()
    .from(m)
    .where(and(filter(input), query ? matched(query) : undefined))
    .orderBy(desc(m.pinned), ...ranking, desc(m.createdAt), desc(m.id))
    .limit(limit)
    .offset(input.offset ?? 0)
    .all();
}

// A global pin must fit even in the agent scope with the largest local total.
export function pinFits(db: Database, item: MemoryItem) {
  // Each injected line costs ceil(bytes("- " + key + ": " + text) / 3) + 1.
  const size = sql<number>`sum((length(cast(${m.key} as blob))+length(cast(${m.text} as blob))+6)/3+1)`;
  const totals = db
    .select({ scope: m.scope, tokens: size })
    .from(m)
    .where(and(ne(m.id, item.id), eq(m.status, 'active'), eq(m.pinned, true)))
    .groupBy(m.scope)
    .all();
  let global = 0;
  let own = 0;
  for (const row of totals) {
    if (row.scope === '@global') global = row.tokens;
    else if (item.scope === '@global' || item.scope === row.scope) own = Math.max(own, row.tokens);
  }
  return (
    global +
      own +
      Math.ceil(new TextEncoder().encode('- ' + item.key + ': ' + item.text).length / 3) +
      1 <=
    400
  );
}
