// Checks that a library README has the headings of docs/development/lib-readme-template.md.

export const REQUIRED_HEADINGS = ['Purpose', 'Public API', 'Tests'] as const;

const FENCE = /^\s*(```|~~~)/;
const HEADING = /^## +(.+?)\s*#*\s*$/;

/** Text of every level-2 heading outside code blocks, lower-cased. */
function headingsOf(markdown: string): string[] {
  let inCode = false;
  const headings: string[] = [];
  for (const line of markdown.split('\n')) {
    if (FENCE.test(line)) inCode = !inCode;
    const match = inCode ? null : HEADING.exec(line);
    if (match?.[1]) headings.push(match[1].toLowerCase());
  }
  return headings;
}

/** What is wrong with a library README, or `undefined` when it has all required headings. */
export function readmeProblem(markdown: string | undefined): string | undefined {
  if (markdown === undefined) return 'has no README.md';
  const found = headingsOf(markdown);
  const missing = REQUIRED_HEADINGS.filter((heading) => !found.includes(heading.toLowerCase()));
  return missing.length > 0 ? `lacks the headings: ${missing.join(', ')}` : undefined;
}
