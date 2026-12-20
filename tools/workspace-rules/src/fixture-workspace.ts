import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { runBun, WORKSPACE_ROOT } from './workspace';

// Builds a throwaway Nx workspace with synthetic libraries, so the real ESLint
// and the real Nx project graph check the import rules of tag-scheme.mjs.

const MODULE_BOUNDARIES = join(import.meta.dir, 'module-boundaries.mjs');

export interface FixtureLibrary {
  /** Path below `libs/`, e.g. `chat/web-feature`; also the alias after `@taube-bot/`. */
  readonly path: string;
  readonly tags: readonly string[];
}

/** A source file that imports one library. */
export interface FixtureImport {
  readonly file: string;
  readonly from: string;
  /** Source of the file for the specifier; defaults to `export * from '<from>'`. */
  readonly code?: (specifier: string) => string;
}

export interface FixtureOptions {
  /** Folder below the temporary directory that holds the workspace root, e.g. `libs/chat/checkout`. */
  readonly rootFolder?: string;
}

const ESLINT_CONFIG = `import nx from '@nx/eslint-plugin';
import { moduleBoundaryConfigs } from ${JSON.stringify(MODULE_BOUNDARIES)};

export default [...nx.configs['flat/base'], ...nx.configs['flat/typescript'], ...moduleBoundaryConfigs];
`;

function write(root: string, file: string, content: string): void {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function writeLibrary(root: string, library: FixtureLibrary): void {
  const name = library.path.replace('/', '-');
  const project = { name, projectType: 'library', tags: library.tags };
  write(root, `libs/${library.path}/project.json`, JSON.stringify(project));
  write(
    root,
    `libs/${library.path}/src/index.ts`,
    `export const ${name.replace(/-/g, '_')} = 1;\n`,
  );
}

function writeWorkspace(root: string, libraries: readonly FixtureLibrary[]): void {
  const paths = Object.fromEntries(
    libraries.map(({ path }) => [`@taube-bot/${path}`, [`./libs/${path}/src/index.ts`]]),
  );
  write(root, 'package.json', JSON.stringify({ name: 'fixture', private: true }));
  const nxJson = { analytics: false, pluginsConfig: { '@nx/js': { analyzeSourceFiles: true } } };
  write(root, 'nx.json', JSON.stringify(nxJson));
  write(root, 'tsconfig.base.json', JSON.stringify({ compilerOptions: { paths } }));
  write(root, 'eslint.config.mjs', ESLINT_CONFIG);
  symlinkSync(join(WORKSPACE_ROOT, 'node_modules'), join(root, 'node_modules'));
  libraries.forEach((library) => writeLibrary(root, library));
}

/** Runs a Node script of the real workspace with Bun in the fixture; a crash throws with its stderr. */
function run(root: string, args: readonly string[]): string {
  // ESLint exits with 1 when it reports problems; any other code is a crash.
  return runBun(root, args, [0, 1]);
}

interface EslintResult {
  readonly filePath: string;
  readonly messages: readonly { readonly ruleId: string | null }[];
}

/** Lints the imports in a fresh fixture workspace; returns the rule IDs reported per file. */
export function lintFixture(
  libraries: readonly FixtureLibrary[],
  imports: readonly FixtureImport[],
  { rootFolder = '' }: FixtureOptions = {},
): Map<string, string[]> {
  const temporary = realpathSync(mkdtempSync(join(tmpdir(), 'taube-bot-boundaries-')));
  const root = join(temporary, rootFolder);
  try {
    mkdirSync(root, { recursive: true });
    writeWorkspace(root, libraries);
    imports.forEach(({ file, from, code = (specifier) => `export * from '${specifier}';\n` }) =>
      write(root, file, code(from)),
    );
    run(root, ['node_modules/nx/dist/bin/nx.js', 'show', 'projects']);
    const output = run(root, ['node_modules/eslint/bin/eslint.js', '--format', 'json', 'libs']);
    const results = JSON.parse(output) as EslintResult[];
    return new Map(
      results.map((result) => [
        result.filePath.slice(root.length + 1),
        result.messages.map((message) => message.ruleId ?? 'parse-error'),
      ]),
    );
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}
