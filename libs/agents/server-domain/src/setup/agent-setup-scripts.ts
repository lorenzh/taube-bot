import { SETUP_SCRIPT_MAX_BYTES, type SetupScriptState } from '@taube-bot/agents/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { createHash, type Hash } from 'node:crypto';
import { readFileSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { assertSlug } from '../agent-folders';
import { MISSING, NOT_A_FILE, readRegularFile } from '../files/read-no-follow';
import { writeReplacing } from '../files/write-replacing';

export interface AgentSetupScript {
  readonly content: string;
  readonly state: SetupScriptState;
}

/**
 * `/workspace/setup.sh` is the only copy of an agent's setup script (spec §3.4): the user sets
 * it through the API, and the agent may change it itself.
 */
export interface AgentSetupScripts {
  read(id: AgentId): AgentSetupScript;
  /** Replaces the file, also a link the agent put there. Throws when that fails. */
  write(id: AgentId, content: string): void;
  /** Digest of the current file for the setup hash; never reads through a link. */
  digest(id: AgentId): string;
}

const SETUP_FILE = 'setup.sh';
const EXECUTABLE = 0o755;
const CHUNK_BYTES = 64 * 1024;

/** Stands for anything but a regular file; no SHA-256 hex digest looks like it. */
const NOT_A_FILE_DIGEST = 'not-a-regular-file';

const EMPTY: AgentSetupScript = { content: '', state: 'ok' };

function readSmallScript(fd: number, size: number): AgentSetupScript {
  if (size > SETUP_SCRIPT_MAX_BYTES) return { content: '', state: 'too-large' };
  return { content: readFileSync(fd, 'utf8'), state: 'ok' };
}

/** Streams the file, which the agent may have made any size. */
function hashFile(fd: number): Hash {
  const hash = createHash('sha256');
  const buffer = Buffer.alloc(CHUNK_BYTES);
  for (let read = readSync(fd, buffer); read > 0; read = readSync(fd, buffer)) {
    hash.update(buffer.subarray(0, read));
  }
  return hash;
}

export function createAgentSetupScripts(dataDir: string): AgentSetupScripts {
  const workspaceOf = (id: AgentId) => {
    assertSlug(id);
    return join(dataDir, 'workspaces', id);
  };
  const pathOf = (id: AgentId) => join(workspaceOf(id), SETUP_FILE);
  return {
    read(id) {
      const script = readRegularFile(pathOf(id), readSmallScript);
      if (script === MISSING) return EMPTY;
      return script === NOT_A_FILE ? { content: '', state: 'not-a-file' } : script;
    },
    write(id, content) {
      writeReplacing(workspaceOf(id), SETUP_FILE, content, EXECUTABLE);
    },
    digest(id) {
      const hash = readRegularFile(pathOf(id), hashFile);
      if (hash === NOT_A_FILE) return NOT_A_FILE_DIGEST;
      return (hash === MISSING ? createHash('sha256') : hash).digest('hex');
    },
  };
}
