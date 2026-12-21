import { AGENT_ID_PATTERN } from '@taube-bot/agents/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { existsSync, lstatSync, mkdirSync, renameSync, rmdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';

/** Folders of an agent below `DATA` (spec §3.1). */
export interface AgentFolders {
  /** Creates workspace and home; safe to call again for an agent that has them. */
  create(id: AgentId): void;
  /** Moves workspace and home to `trash/<id>-<UTC time>/` and returns that folder. */
  moveToTrash(id: AgentId, at: Date): string;
}

/** Folders of the workspace the agent writes to (spec §9.2). */
const WORKSPACE_FOLDERS = ['notes', 'inbox', 'tasks'] as const;

/** The server renders `AGENTS.md` before each start; Claude reads it as `CLAUDE.md` (spec §9.2). */
const INSTRUCTION_FILE = 'AGENTS.md';
const CLAUDE_FILE = 'CLAUDE.md';

/** `2026-12-21T10:15:30.123Z` → `20261221T101530123Z`: ISO 8601 basic format, safe in file names. */
function compactUtc(time: Date): string {
  return time.toISOString().replaceAll(/[-:.]/g, '');
}

/** Also true for a dangling link: CLAUDE.md points to AGENTS.md, which the server renders before a start. */
function entryExists(path: string): boolean {
  return lstatSync(path, { throwIfNoEntry: false }) !== undefined;
}

function createWorkspace(workspace: string): void {
  for (const folder of WORKSPACE_FOLDERS) {
    mkdirSync(join(workspace, folder), { recursive: true });
  }
  const claudeFile = join(workspace, CLAUDE_FILE);
  if (!entryExists(claudeFile)) symlinkSync(INSTRUCTION_FILE, claudeFile);
}

/** File system calls a test can replace to simulate a failed move. */
export interface FolderSystem {
  readonly rename: (from: string, to: string) => void;
}

const NODE_FOLDER_SYSTEM: FolderSystem = { rename: renameSync };

/** IDs come from the database; checking the shape keeps a bad caller out of other folders. */
export function assertSlug(id: AgentId): void {
  if (!AGENT_ID_PATTERN.test(id)) throw new Error(`Not an agent ID: ${JSON.stringify(id)}`);
}

function isAlreadyThere(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'EEXIST';
}

/** Creates a new trash folder; one that exists (same millisecond) is never reused. */
function createTrashFolder(trashDir: string, name: string): string {
  mkdirSync(trashDir, { recursive: true });
  // `<name>`, then `<name>-2`, `<name>-3`, …
  for (let attempt = 1; ; attempt += 1) {
    const folder = join(trashDir, attempt === 1 ? name : `${name}-${attempt}`);
    try {
      mkdirSync(folder);
      return folder;
    } catch (error) {
      if (!isAlreadyThere(error)) throw error;
    }
  }
}

interface Move {
  readonly from: string;
  readonly to: string;
}

/** Moves the folders that exist; when one move fails, the earlier ones go back. */
function moveAll(fs: FolderSystem, moves: readonly Move[]): void {
  const done: Move[] = [];
  try {
    for (const move of moves.filter(({ from }) => existsSync(from))) {
      fs.rename(move.from, move.to);
      done.push(move);
    }
  } catch (error) {
    for (const { from, to } of done.reverse()) fs.rename(to, from);
    throw error;
  }
}

/** Agent folders in `DATA/workspaces`, `DATA/homes` and `DATA/trash`. */
export function createAgentFolders(
  dataDir: string,
  fs: FolderSystem = NODE_FOLDER_SYSTEM,
): AgentFolders {
  const workspaceOf = (id: AgentId) => join(dataDir, 'workspaces', id);
  const homeOf = (id: AgentId) => join(dataDir, 'homes', id);
  const trashDir = join(dataDir, 'trash');
  return {
    create(id) {
      assertSlug(id);
      createWorkspace(workspaceOf(id));
      mkdirSync(homeOf(id), { recursive: true });
    },
    moveToTrash(id, at) {
      assertSlug(id);
      const target = createTrashFolder(trashDir, `${id}-${compactUtc(at)}`);
      try {
        moveAll(fs, [
          { from: workspaceOf(id), to: join(target, 'workspace') },
          { from: homeOf(id), to: join(target, 'home') },
        ]);
      } catch (error) {
        rmdirSync(target);
        throw error;
      }
      return target;
    },
  };
}
