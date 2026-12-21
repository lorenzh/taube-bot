import { closeSync, constants, fstatSync, openSync } from 'node:fs';

/**
 * Never follow a link at the name, and never wait on a named pipe an agent put there:
 * a pipe opens at once and then fails the regular-file check.
 */
const READ_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

/** `ELOOP`: a link at the name. `ENXIO`: a socket. */
const NOT_A_FILE_CODES = new Set(['ELOOP', 'ENXIO']);

export const MISSING = 'missing';
export const NOT_A_FILE = 'not-a-file';

function codeOf(error: unknown): unknown {
  return error instanceof Error && 'code' in error ? error.code : undefined;
}

function openNoFollow(path: string): number | typeof MISSING | typeof NOT_A_FILE {
  try {
    return openSync(path, READ_FLAGS);
  } catch (error) {
    const code = codeOf(error);
    if (code === 'ENOENT') return MISSING;
    if (NOT_A_FILE_CODES.has(String(code))) return NOT_A_FILE;
    throw error;
  }
}

/**
 * Hands a regular file at `path` to `read` and closes it after. Agents own their workspace,
 * so a link there may point anywhere on the host, for example at the server's database; the
 * server never reads through it.
 */
export function readRegularFile<Value>(
  path: string,
  read: (fd: number, size: number) => Value,
): Value | typeof MISSING | typeof NOT_A_FILE {
  const fd = openNoFollow(path);
  if (typeof fd !== 'number') return fd;
  try {
    const stats = fstatSync(fd);
    return stats.isFile() ? read(fd, stats.size) : NOT_A_FILE;
  } finally {
    closeSync(fd);
  }
}
