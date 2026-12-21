// Reads the tables of docs/development/architecture.md that the architecture test compares with the workspace.

export interface MapRow {
  readonly path: string;
  readonly status: string;
  readonly tags: readonly string[];
}

const CODE_SPAN = /`([^`]+)`/g;

/** Rows of the first Markdown table after a heading, as lists of trimmed cells. */
function tableAfter(markdown: string, heading: string): string[][] {
  const start = markdown.indexOf(heading);
  if (start === -1) return [];
  const lines = markdown.slice(start).split('\n').slice(1);
  const rest = lines.slice(lines.findIndex((line) => line.startsWith('|')));
  const end = rest.findIndex((line) => !line.startsWith('|'));
  const table = end === -1 ? rest : rest.slice(0, end);
  // Skip the header and the separator row.
  return table.slice(2).map((line) =>
    line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim()),
  );
}

const codeSpans = (cell: string): string[] =>
  [...cell.matchAll(CODE_SPAN)].map((match) => match[1] ?? '');

/** Repository map: one row per app, library or tool with path, status and tags. */
export function readRepositoryMap(markdown: string): MapRow[] {
  return tableAfter(markdown, '## Repository map').map(([path = '', status = '', tags = '']) => ({
    path: codeSpans(path)[0] ?? '',
    status,
    tags: codeSpans(tags),
  }));
}

/** Dependency table: domain → domains it may depend on. */
export function readDomainDependencies(markdown: string): Record<string, string[]> {
  return Object.fromEntries(
    tableAfter(markdown, '### Dependency rules').map(([domain = '', dependencies = '']) => [
      codeSpans(domain)[0] ?? '',
      codeSpans(dependencies),
    ]),
  );
}

/** Paths of rows with status `exists` that no Nx project has as its root. */
export function missingProjects(rows: readonly MapRow[], roots: readonly string[]): string[] {
  return rows
    .filter(({ status, path }) => status === 'exists' && !roots.includes(path))
    .map(({ path }) => path);
}

/** Paths of rows with status `folder` (a plain folder, not an Nx project) that do not exist. */
export function missingFolders(
  rows: readonly MapRow[],
  exists: (path: string) => boolean,
): string[] {
  return rows
    .filter(({ status, path }) => status === 'folder' && !exists(path))
    .map(({ path }) => path);
}
