import { dirname, join } from 'node:path';

/**
 * The pinned `@losoft/taube` of the workspace: the same version as the agent image
 * (spec §10.3). It ships the CLI and the test adapter `taube-test-acp`.
 */
const PACKAGE_DIR = dirname(Bun.resolveSync('@losoft/taube/package.json', import.meta.dir));

export const TAUBE_CLI = join(PACKAGE_DIR, 'dist', 'cli.js');
export const TEST_ADAPTER = join(PACKAGE_DIR, 'dist', 'taube-test-acp.js');

/** Bun runs both, as it runs every tool of the workspace. */
export const BUN = process.execPath;
