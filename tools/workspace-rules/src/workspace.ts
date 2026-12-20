import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Project } from './tag-check';

// Reads the parts of the real workspace that the architecture test checks.

export const WORKSPACE_ROOT = join(import.meta.dir, '../../..');
/** Nx projects live in these folders, each with a project.json. */
const PROJECT_FILES = new Bun.Glob('{apps,libs,tools}/**/project.json');

const readJson = (path: string): unknown =>
  JSON.parse(readFileSync(join(WORKSPACE_ROOT, path), 'utf8'));

export function readProjects(): Project[] {
  return [...PROJECT_FILES.scanSync({ cwd: WORKSPACE_ROOT })]
    .filter((file) => !file.includes('node_modules'))
    .map((file) => {
      const { tags = [] } = readJson(file) as { tags?: string[] };
      return { root: dirname(file), tags };
    })
    .sort((a, b) => a.root.localeCompare(b.root));
}

export function readArchitectureDoc(): string {
  return readFileSync(join(WORKSPACE_ROOT, 'docs/development/architecture.md'), 'utf8');
}

/** Path aliases of tsconfig.base.json: alias → first target path. */
export function readPathAliases(): Record<string, string | undefined> {
  const config = readJson('tsconfig.base.json') as {
    compilerOptions: { paths: Record<string, string[]> };
  };
  return Object.fromEntries(
    Object.entries(config.compilerOptions.paths).map(([alias, [target]]) => [alias, target]),
  );
}
