import type { MemoryRepository } from '@taube-bot/chat/server-data';

export function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
}

function digest(scope: string, value: string) {
  return Bun.SHA256.hash(scope + '\0' + value, 'hex');
}

// Capture all revisions and any dependent proposals before the cascading delete.
export function forget(repo: MemoryRepository, id: number) {
  for (const { scope, text, sourceId } of repo.removedValues(id)) {
    // A zero length identifies a source marker. Stored values are never empty.
    if (sourceId) repo.exclude({ scope, length: 0, digest: digest(scope, 'source:' + sourceId) });
    const value = normalize(text);
    if (value) repo.exclude({ scope, length: value.length, digest: digest(scope, value) });
  }
  repo.remove(id);
}

type Index = Map<string, Map<number, Set<string>>>;

function indexFor(repo: MemoryRepository, agent: string) {
  const index: Index = new Map();
  for (const row of repo.excluded(agent)) {
    const lengths = index.get(row.scope) ?? new Map<number, Set<string>>();
    const hashes = lengths.get(row.length) ?? new Set<string>();
    hashes.add(row.digest);
    lengths.set(row.length, hashes);
    index.set(row.scope, lengths);
  }
  return index;
}

function boundary(text: string, start: number, end: number) {
  return (
    !/[\p{L}\p{M}\p{N}]$/u.test(text.slice(0, start)) &&
    !/^[\p{L}\p{M}\p{N}]/u.test(text.slice(end))
  );
}

function includesFact(text: string, value: string) {
  if (!value) return false;
  let at = text.indexOf(value);
  while (at !== -1) {
    if (boundary(text, at, at + value.length)) return true;
    at = text.indexOf(value, at + 1);
  }
  return false;
}

// Hash each candidate once per scope and distinct length, independent of how many
// deleted values have that length. Summary fields are bounded by the contract.
function matches(
  text: string,
  active: Set<string>,
  scope: string,
  lengths: Map<number, Set<string>>,
) {
  for (const [length, hashes] of lengths) {
    if (!length) continue;
    for (let i = 0; i + length <= text.length; i++) {
      if (!boundary(text, i, i + length)) continue;
      const value = text.slice(i, i + length);
      if (!active.has(value) && hashes.has(digest(scope, value))) return true;
    }
  }
  return false;
}

function referencesWithheld(index: Index, withheld: Set<number>, sources: number[]) {
  for (const id of sources) {
    if (withheld.has(id)) return true;
    for (const [scope, lengths] of index)
      if (lengths.get(0)?.has(digest(scope, 'source:' + id))) return true;
  }
  return false;
}

export function suppression(repo: MemoryRepository, agent: string) {
  const active = new Set<string>();
  const stale = new Set<string>();
  const withheld = new Set<number>();
  for (const fact of repo.factValues(agent)) {
    if (!fact.current && fact.sourceId) withheld.add(fact.sourceId);
    (fact.current ? active : stale).add(normalize(fact.text));
  }
  const index = indexFor(repo, agent);
  return (summary: string, sources: number[] = []) => {
    if (referencesWithheld(index, withheld, sources)) return true;
    const text = normalize(summary);
    for (const value of stale) if (!active.has(value) && includesFact(text, value)) return true;
    for (const [scope, lengths] of index) if (matches(text, active, scope, lengths)) return true;
    return false;
  };
}
