import { AGENTS_ERROR } from '@taube-bot/agents/contracts';
import type { Logger } from '@taube-bot/platform/server-kit';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { assertSlug } from '../agent-folders';
import { writeReplacing } from '../files/write-replacing';

/** Rendered content of `DATA/global/AGENTS.md` and `setup.sh` (spec §9.2). */
export interface RenderedFiles {
  readonly instructions: string;
  readonly setupScript: string;
}

export type FileWriteError = typeof AGENTS_ERROR.fileWriteFailed;

/**
 * The server writes these files before each start, also into a stopped agent's workspace
 * (spec §3.2). The agent's own `setup.sh` is not among them: the agent may change it
 * (spec §3.4), so only the API writes it (`createAgentSetupScripts`).
 */
export interface InstructionFiles {
  /** `DATA/global/AGENTS.md` and `setup.sh`, mounted read-only at `/root/.agents`. */
  writeGlobalInstructions(instructions: string): Result<void, FileWriteError>;
  writeGlobal(files: RenderedFiles): Result<void, FileWriteError>;
  /** `DATA/workspaces/<id>/AGENTS.md`, in the agent's `/workspace`. */
  writeWorkspace(id: AgentId, instructions: string): Result<void, FileWriteError>;
}

const INSTRUCTION_FILE = 'AGENTS.md';
const SETUP_FILE = 'setup.sh';
const READABLE = 0o644;
const EXECUTABLE = 0o755;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function writeGlobalFiles(dir: string, files: RenderedFiles): void {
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
  const write = (dir: string, writeFiles: () => void): Result<void, FileWriteError> => {
    try {
      writeFiles();
      return ok(undefined);
    } catch (error) {
      logger.error('writing instruction files failed', { dir, cause: messageOf(error) });
      return err(AGENTS_ERROR.fileWriteFailed);
    }
  };
  return {
    writeGlobalInstructions(instructions) {
      const dir = join(dataDir, 'global');
      return write(dir, () => {
        mkdirSync(dir, { recursive: true });
        writeReplacing(dir, INSTRUCTION_FILE, instructions, READABLE);
      });
    },
    writeGlobal(files) {
      const dir = join(dataDir, 'global');
      mkdirSync(dir, { recursive: true });
      return write(dir, () => writeGlobalFiles(dir, files));
    },
    writeWorkspace(id, instructions) {
      assertSlug(id);
      const dir = join(dataDir, 'workspaces', id);
      return write(dir, () => writeReplacing(dir, INSTRUCTION_FILE, instructions, READABLE));
    },
  };
}
