const WORD = /[\p{L}\p{N}\p{M}]+/gu;

// Match the search index's Latin accent folding without changing the displayed text.
function key(word: string) {
  return word
    .normalize('NFD')
    .toLowerCase()
    .replace(/(\p{Script=Latin})\p{M}+/gu, '$1');
}

/** Split the original string at complete tokens. Never parse markup or compile user input. */
export function highlight(text: string, query: string) {
  const words = new Set((query.match(WORD) ?? []).map(key));
  const parts: { text: string; match: boolean }[] = [];
  let start = 0;
  for (const token of text.matchAll(WORD)) {
    if (!words.has(key(token[0]))) continue;
    if (start < token.index) parts.push({ text: text.slice(start, token.index), match: false });
    parts.push({ text: token[0], match: true });
    start = token.index + token[0].length;
  }
  if (start < text.length) parts.push({ text: text.slice(start), match: false });
  return parts;
}

export function previews<T extends { excerpt: string }>(hits: T[], query: string) {
  return hits.map((hit) => ({ hit, parts: highlight(hit.excerpt, query) }));
}
