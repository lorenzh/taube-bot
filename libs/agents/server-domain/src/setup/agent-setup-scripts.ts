import {
  AGENT_SCRIPT_MAX_BYTES,
  SETUP_SCRIPT_MAX_BYTES,
  type SetupScriptState,
} from '@taube-bot/agents/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { createHash } from 'node:crypto';
import { readSync } from 'node:fs';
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
  /**
   * Digest of the current file for the setup hash; never reads through a link.
   * `SCRIPT_TOO_LARGE` for a file over `AGENT_SCRIPT_MAX_BYTES`.
   */
  digest(id: AgentId): string;
}

const SETUP_FILE = 'setup.sh';
const EXECUTABLE = 0o755;

/** Stands for anything but a regular file; no SHA-256 hex digest looks like it. */
const NOT_A_FILE_DIGEST = 'not-a-regular-file';

/** `digest` of a file larger than `AGENT_SCRIPT_MAX_BYTES`, which the setup refuses. */
export const SCRIPT_TOO_LARGE = 'too-large';

const EMPTY: AgentSetupScript = { content: '', state: 'ok' };
const SHOWN_TOO_LARGE: AgentSetupScript = { content: '', state: 'too-large' };

/**
 * Up to `limit + 1` bytes from the start of the file, or `undefined` when it holds more than
 * `limit`. The size from `fstat` decides first, so a huge (or sparse) file is never read;
 * the read stays bounded for a file the agent makes larger in between.
 */
function readAtMost(fd: number, size: number, limit: number): Buffer | undefined {
  if (size > limit) return undefined;
  const buffer = Buffer.alloc(limit + 1);
  let length = 0;
  for (let read = -1; read !== 0 && length < buffer.length; length += read) {
    read = readSync(fd, buffer, length, buffer.length - length, length);
  }
  return length > limit ? undefined : buffer.subarray(0, length);
}

function readShownScript(fd: number, size: number): AgentSetupScript {
  const bytes = readAtMost(fd, size, SETUP_SCRIPT_MAX_BYTES);
  return bytes === undefined ? SHOWN_TOO_LARGE : { content: bytes.toString('utf8'), state: 'ok' };
}

/** SHA-256 of an open script whose `fstat` size was `size`; exported for the growing-file case. */
export function digestOpenScript(fd: number, size: number): string {
  const bytes = readAtMost(fd, size, AGENT_SCRIPT_MAX_BYTES);
  return bytes === undefined ? SCRIPT_TOO_LARGE : createHash('sha256').update(bytes).digest('hex');
}

export function createAgentSetupScripts(dataDir: string): AgentSetupScripts {
  const workspaceOf = (id: AgentId) => {
    assertSlug(id);
    return join(dataDir, 'workspaces', id);
  };
  const pathOf = (id: AgentId) => join(workspaceOf(id), SETUP_FILE);
  return {
    read(id) {
      const script = readRegularFile(pathOf(id), readShownScript);
      if (script === MISSING) return EMPTY;
      return script === NOT_A_FILE ? { content: '', state: 'not-a-file' } : script;
    },
    write(id, content) {
      writeReplacing(workspaceOf(id), SETUP_FILE, content, EXECUTABLE);
    },
    digest(id) {
      const digest = readRegularFile(pathOf(id), digestOpenScript);
      if (digest === NOT_A_FILE) return NOT_A_FILE_DIGEST;
      return digest === MISSING ? createHash('sha256').digest('hex') : digest;
    },
  };
}
