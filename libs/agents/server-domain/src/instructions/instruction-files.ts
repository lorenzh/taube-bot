import { AGENTS_ERROR } from '@taube-bot/agents/contracts';
import type { Logger } from '@taube-bot/platform/server-kit';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { assertSlug } from '../agent-folders';
import { writeReplacing } from './write-replacing';

/** Rendered content of one `AGENTS.md` and its `setup.sh` (spec §9.2). */
export interface RenderedFiles {
  readonly instructions: string;
  readonly setupScript: string;
}

export type FileWriteError = typeof AGENTS_ERROR.fileWriteFailed;

/** The server writes these files before each start, also into a stopped agent's workspace (spec §3.2). */
export interface InstructionFiles {
  /** `DATA/global/AGENTS.md` and `setup.sh`, mounted read-only at `/root/.agents`. */
  writeGlobal(files: RenderedFiles): Result<void, FileWriteError>;
  /** `DATA/workspaces/<id>/AGENTS.md` and `setup.sh`, the agent's `/workspace`. */
  writeWorkspace(id: AgentId, files: RenderedFiles): Result<void, FileWriteError>;
}

const INSTRUCTION_FILE = 'AGENTS.md';
const SETUP_FILE = 'setup.sh';
const READABLE = 0o644;
const EXECUTABLE = 0o755;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function writeBoth(dir: string, files: RenderedFiles): void {
  writeReplacing(dir, INSTRUCTION_FILE, files.instructions, READABLE);
  writeReplacing(dir, SETUP_FILE, files.setupScript, EXECUTABLE);
}

export interface InstructionFilesSetup {
  /** `DATA` (spec §3.1). */
  readonly dataDir: string;
  readonly logger: Logger;
}

/** Instruction and setup files below `DATA` (spec §3.1, §9.2). */
export function createInstructionFiles({
  dataDir,
  logger,
}: InstructionFilesSetup): InstructionFiles {
  const write = (dir: string, files: RenderedFiles): Result<void, FileWriteError> => {
    try {
      writeBoth(dir, files);
      return ok(undefined);
    } catch (error) {
      logger.error('writing instruction files failed', { dir, cause: messageOf(error) });
      return err(AGENTS_ERROR.fileWriteFailed);
    }
  };
  return {
    writeGlobal(files) {
      const dir = join(dataDir, 'global');
      mkdirSync(dir, { recursive: true });
      return write(dir, files);
    },
    writeWorkspace(id, files) {
      assertSlug(id);
      return write(join(dataDir, 'workspaces', id), files);
    },
  };
}
