import type { AgentId } from '@taube-bot/shared/contracts';
import { existsSync, lstatSync, mkdirSync, renameSync, symlinkSync } from 'node:fs';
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

function moveIfPresent(from: string, to: string): void {
  if (existsSync(from)) renameSync(from, to);
}

/** Agent folders in `DATA/workspaces`, `DATA/homes` and `DATA/trash`. */
export function createAgentFolders(dataDir: string): AgentFolders {
  const workspaceOf = (id: AgentId) => join(dataDir, 'workspaces', id);
  const homeOf = (id: AgentId) => join(dataDir, 'homes', id);
  return {
    create(id) {
      createWorkspace(workspaceOf(id));
      mkdirSync(homeOf(id), { recursive: true });
    },
    moveToTrash(id, at) {
      const target = join(dataDir, 'trash', `${id}-${compactUtc(at)}`);
      mkdirSync(target, { recursive: true });
      moveIfPresent(workspaceOf(id), join(target, 'workspace'));
      moveIfPresent(homeOf(id), join(target, 'home'));
      return target;
    },
  };
}
