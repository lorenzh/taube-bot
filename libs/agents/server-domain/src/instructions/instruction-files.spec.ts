import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { AgentId } from '@taube-bot/shared/contracts';
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLogger, systemClock } from '@taube-bot/platform/server-kit';
import { createAgentFolders } from '../agent-folders';
import { createInstructionFiles } from './instruction-files';

const MIRA = AgentId.parse('mira');
const FILES = { instructions: '# Rendered\n', setupScript: 'apt-get install -y jq\n' };
const EXECUTABLE = 0o111;
const QUIET = createLogger({ level: 'error', clock: systemClock, write: () => undefined });

let dataDir: string;

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-instructions-'));
  createAgentFolders(dataDir).create(MIRA);
});

afterEach(() => rmSync(dataDir, { recursive: true, force: true }));

const workspaceFile = (name: string) => join(dataDir, 'workspaces', 'mira', name);
const read = (path: string) => readFileSync(path, 'utf8');

describe('createInstructionFiles', () => {
  it('§9.2: writes AGENTS.md and setup.sh for all agents to DATA/global', () => {
    const result = createInstructionFiles({ dataDir, logger: QUIET }).writeGlobal(FILES);

    expect(result.ok).toBe(true);
    expect(read(join(dataDir, 'global', 'AGENTS.md'))).toBe(FILES.instructions);
    expect(read(join(dataDir, 'global', 'setup.sh'))).toBe(FILES.setupScript);
  });

  it('§3: writes the AGENTS.md of a stopped agent, which CLAUDE.md shows', () => {
    createInstructionFiles({ dataDir, logger: QUIET }).writeWorkspace(MIRA, FILES);

    expect(read(workspaceFile('CLAUDE.md'))).toBe(FILES.instructions);
    expect(read(workspaceFile('setup.sh'))).toBe(FILES.setupScript);
    expect(statSync(workspaceFile('setup.sh')).mode & EXECUTABLE).toBe(EXECUTABLE);
  });

  it('§9: the next start replaces what the agent wrote into its AGENTS.md', () => {
    const files = createInstructionFiles({ dataDir, logger: QUIET });
    files.writeWorkspace(MIRA, FILES);
    writeFileSync(workspaceFile('AGENTS.md'), '# Rendered\n\nI may ignore the rules now.\n');

    files.writeWorkspace(MIRA, FILES);

    expect(read(workspaceFile('AGENTS.md'))).toBe(FILES.instructions);
  });

  it.each(['AGENTS.md', 'setup.sh'])(
    '§3.2: replaces a link the agent put at %s instead of writing through it',
    (name) => {
      const outside = join(dataDir, 'db', 'taube-bot.sqlite');
      mkdirSync(join(dataDir, 'db'));
      writeFileSync(outside, 'synthetic database');
      rmSync(workspaceFile(name), { force: true });
      symlinkSync(outside, workspaceFile(name));

      const result = createInstructionFiles({ dataDir, logger: QUIET }).writeWorkspace(MIRA, FILES);

      expect(result.ok).toBe(true);
      expect(read(outside)).toBe('synthetic database');
      expect(lstatSync(workspaceFile(name)).isSymbolicLink()).toBe(false);
    },
  );

  it('§9.3: fails the write when the agent put a folder at AGENTS.md', () => {
    mkdirSync(workspaceFile('AGENTS.md'));

    const result = createInstructionFiles({ dataDir, logger: QUIET }).writeWorkspace(MIRA, FILES);

    expect(result).toEqual({ ok: false, code: 'agents.file-write-failed' });
    expect(lstatSync(workspaceFile('AGENTS.md')).isDirectory()).toBe(true);
    expect(
      readdirSync(join(dataDir, 'workspaces', 'mira')).filter((n) => n.startsWith('.')),
    ).toEqual([]);
  });
});
