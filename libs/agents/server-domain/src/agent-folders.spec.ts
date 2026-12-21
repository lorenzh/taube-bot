import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { AgentId } from '@taube-bot/shared/contracts';
import { existsSync, mkdtempSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgentFolders } from './agent-folders';

const MIRA = AgentId.parse('mira');
const AT = new Date('2026-12-21T09:30:00.000Z');

let dataDir: string;

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-folders-'));
});

afterEach(() => rmSync(dataDir, { recursive: true, force: true }));

describe('createAgentFolders', () => {
  it('§9.1: a second delete in the same millisecond gets its own trash folder', () => {
    const folders = createAgentFolders(dataDir);
    folders.create(MIRA);
    const first = folders.moveToTrash(MIRA, AT);
    folders.create(MIRA);

    const second = folders.moveToTrash(MIRA, AT);

    expect([first, second]).toEqual([
      join(dataDir, 'trash', 'mira-20261221T093000000Z'),
      join(dataDir, 'trash', 'mira-20261221T093000000Z-2'),
    ]);
    expect(readdirSync(second).sort()).toEqual(['home', 'workspace']);
  });

  it('§9.1: puts the workspace back when the home cannot move', () => {
    const failHomeMove = (from: string, to: string) => {
      if (to.endsWith('home')) throw new Error('EXDEV');
      renameSync(from, to);
    };
    const folders = createAgentFolders(dataDir, { rename: failHomeMove });
    folders.create(MIRA);

    expect(() => folders.moveToTrash(MIRA, AT)).toThrow('EXDEV');
    expect(existsSync(join(dataDir, 'workspaces', 'mira', 'notes'))).toBe(true);
    expect(readdirSync(join(dataDir, 'trash'))).toEqual([]);
  });

  it('refuses an ID that is not a slug before it builds a path', () => {
    const folders = createAgentFolders(dataDir);

    expect(() => folders.create('../outside' as AgentId)).toThrow();
    expect(existsSync(join(dataDir, 'outside'))).toBe(false);
  });
});
