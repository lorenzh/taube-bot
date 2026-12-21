import { LAUNCHER_ERROR, type LauncherErrorCode } from '@taube-bot/platform/launcher-contracts';
import { err, ok, type Result } from '@taube-bot/shared/contracts';
import type { Stats } from 'node:fs';
import { lstat, realpath } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

type MountCode = typeof LAUNCHER_ERROR.mountRejected | typeof LAUNCHER_ERROR.mountMissing;

const ENOENT = 'ENOENT';

const isMissing = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === ENOENT;

/** `lstat` that tells a missing path from other failures. */
async function lstatOf(path: string): Promise<Stats | MountCode> {
  try {
    return await lstat(path);
  } catch (error) {
    return isMissing(error) ? LAUNCHER_ERROR.mountMissing : LAUNCHER_ERROR.mountRejected;
  }
}

/** Every component below DATA must be a directory, none a symlink. */
async function checkComponents(
  dataDir: string,
  parts: readonly string[],
): Promise<MountCode | undefined> {
  let current = dataDir;
  for (const part of parts) {
    current = join(current, part);
    const stats = await lstatOf(current);
    if (typeof stats === 'string') return stats;
    if (stats.isSymbolicLink() || !stats.isDirectory()) return LAUNCHER_ERROR.mountRejected;
  }
  return undefined;
}

async function checkSource(dataDir: string, realData: string, source: string) {
  const parts = relative(dataDir, source).split(sep);
  if (parts.some((part) => part === '' || part === '..')) return LAUNCHER_ERROR.mountRejected;
  const problem = await checkComponents(dataDir, parts);
  if (problem !== undefined) return problem;
  const real = await realpath(source).catch(() => undefined);
  return real === join(realData, ...parts) ? undefined : LAUNCHER_ERROR.mountRejected;
}

/**
 * Checks bind sources below `DATA` before Docker mounts them (spec §8.5). The
 * server may write in `DATA`; a compromised server could put a symlink such as
 * `workspaces/evil -> /` there, and Docker would follow it and mount the host.
 * So every path component must be a real directory, and the resolved path must
 * be exactly the expected one. A missing directory is refused: the server
 * creates it; Docker would create it as root, and the launcher mounts DATA
 * read-only. A check cannot close the window between it and Docker's mount.
 */
export async function checkBindSources(
  dataDir: string,
  sources: readonly string[],
): Promise<Result<undefined, LauncherErrorCode>> {
  const realData = await realpath(dataDir).catch(() => undefined);
  if (realData === undefined) return err(LAUNCHER_ERROR.mountMissing);
  for (const source of sources) {
    const problem = await checkSource(dataDir, realData, source);
    if (problem !== undefined) return err(problem);
  }
  return ok(undefined);
}
