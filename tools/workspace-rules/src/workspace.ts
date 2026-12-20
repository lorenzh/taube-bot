import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Project } from './tag-check';

// Reads the parts of the real workspace that the architecture test checks.

export const WORKSPACE_ROOT = join(import.meta.dir, '../../..');
const readJson = (path: string): unknown =>
  JSON.parse(readFileSync(join(WORKSPACE_ROOT, path), 'utf8'));

const NX_BIN = join(WORKSPACE_ROOT, 'node_modules/nx/dist/bin/nx.js');

/** Environment without the variables of a surrounding Nx run, so Nx sees the workspace at `cwd` only. */
function nxEnv(): Record<string, string | undefined> {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('NX_')),
  );
  return { ...env, NX_DAEMON: 'false', NX_NO_CLOUD: 'true' };
}

/**
 * Runs Bun (the running executable, not whatever `bun` is first on PATH) in `cwd` and returns its stdout.
 * Fails with the stderr unless the exit code is one of `okCodes`.
 */
export function runBun(
  cwd: string,
  args: readonly string[],
  okCodes: readonly number[] = [0],
): string {
  const result = Bun.spawnSync([process.execPath, ...args], { cwd, env: nxEnv() });
  // A null exit code means the process was killed by a signal.
  if (result.exitCode === null || !okCodes.includes(result.exitCode)) {
    const command = args.join(' ');
    throw new Error(`bun ${command} exited with ${result.exitCode}: ${result.stderr.toString()}`);
  }
  return result.stdout.toString();
}

interface GraphNode {
  readonly data: { readonly root: string; readonly tags?: string[] };
}

/** Every project the Nx project graph knows, wherever it lives. */
export function readProjects(): Project[] {
  const output = runBun(WORKSPACE_ROOT, [NX_BIN, 'graph', '--print']);
  const { graph } = JSON.parse(output) as { graph: { nodes: Record<string, GraphNode> } };
  return Object.values(graph.nodes)
    .map(({ data }) => ({ root: data.root, tags: data.tags ?? [] }))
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
