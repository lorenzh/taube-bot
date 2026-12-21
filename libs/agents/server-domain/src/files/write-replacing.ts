import { randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  fchmodSync,
  fsyncSync,
  openSync,
  renameSync,
  rmSync,
  writeSync,
} from 'node:fs';
import { join } from 'node:path';

/** Create a new file and never follow a link that sits at its name. */
const NEW_FILE_FLAGS =
  constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW;

function writeNewFile(path: string, content: string, mode: number): void {
  const fd = openSync(path, NEW_FILE_FLAGS, mode);
  try {
    // `openSync` applies the umask; the mode must not depend on the server's.
    fchmodSync(fd, mode);
    writeSync(fd, content);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/**
 * Writes `content` to `dir/name` as a new file and renames it over the old entry. Agents own
 * their workspace and may put a link (or a hard link) at `AGENTS.md` or `setup.sh`; opening
 * that name would write into the link's target, possibly outside the workspace, for example
 * the server's database. The rename replaces the link itself, so the server never writes
 * through it. Throws when the write or the rename fails, for example at a folder of that name.
 */
export function writeReplacing(dir: string, name: string, content: string, mode: number): void {
  const temporary = join(dir, `.${name}.${randomUUID()}.tmp`);
  try {
    writeNewFile(temporary, content, mode);
    renameSync(temporary, join(dir, name));
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}
