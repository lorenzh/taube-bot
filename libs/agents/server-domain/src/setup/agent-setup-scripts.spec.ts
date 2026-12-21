import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { AGENT_SCRIPT_MAX_BYTES, SETUP_SCRIPT_MAX_BYTES } from '@taube-bot/agents/contracts';
import { AgentId } from '@taube-bot/shared/contracts';
import {
  closeSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgentFolders } from '../agent-folders';
import {
  createAgentSetupScripts,
  digestOpenScript,
  SCRIPT_TOO_LARGE,
  type AgentSetupScripts,
} from './agent-setup-scripts';

const MIRA = AgentId.parse('mira');

let dataDir: string;
let scripts: AgentSetupScripts;

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-setup-scripts-'));
  createAgentFolders(dataDir).create(MIRA);
  scripts = createAgentSetupScripts(dataDir);
});

afterEach(() => rmSync(dataDir, { recursive: true, force: true }));

const scriptPath = () => join(dataDir, 'workspaces', 'mira', 'setup.sh');

/** A file outside the workspace that an agent's link may point to. */
function outsideFile(): string {
  const outside = join(dataDir, 'db', 'taube-bot.sqlite');
  mkdirSync(join(dataDir, 'db'), { recursive: true });
  writeFileSync(outside, 'synthetic database');
  return outside;
}

describe('agent setup scripts', () => {
  it('§3.4: reads the script the agent changed itself', () => {
    scripts.write(MIRA, 'apt-get install -y jq\n');
    writeFileSync(scriptPath(), 'apt-get install -y jq ripgrep\n');

    expect(scripts.read(MIRA)).toEqual({ content: 'apt-get install -y jq ripgrep\n', state: 'ok' });
  });

  it('§3.4: an agent without a setup.sh has an empty script', () => {
    expect(scripts.read(MIRA)).toEqual({ content: '', state: 'ok' });
  });

  it('§3.2: never reads through a link the agent put at setup.sh', () => {
    symlinkSync(outsideFile(), scriptPath());

    expect(scripts.read(MIRA)).toEqual({ content: '', state: 'not-a-file' });
  });

  it('§3.2: a named pipe at setup.sh reads as not a file without blocking', () => {
    Bun.spawnSync(['mkfifo', scriptPath()]);

    expect(scripts.read(MIRA)).toEqual({ content: '', state: 'not-a-file' });
  });

  it('§3.4: a script the agent made larger than 16 KB is not shown', () => {
    writeFileSync(scriptPath(), 'a'.repeat(SETUP_SCRIPT_MAX_BYTES + 1));

    expect(scripts.read(MIRA)).toEqual({ content: '', state: 'too-large' });
  });

  it('§3.4: the digest changes with the content, also above 16 KB', () => {
    writeFileSync(scriptPath(), 'a'.repeat(SETUP_SCRIPT_MAX_BYTES + 1));
    const before = scripts.digest(MIRA);
    writeFileSync(scriptPath(), 'b'.repeat(SETUP_SCRIPT_MAX_BYTES + 1));

    expect(scripts.digest(MIRA)).not.toBe(before);
    expect(scripts.digest(MIRA)).toBe(scripts.digest(MIRA));
  });

  it('§3.4: a link at setup.sh changes the digest without being followed', () => {
    scripts.write(MIRA, 'apt-get install -y jq\n');
    const before = scripts.digest(MIRA);
    rmSync(scriptPath());
    const outside = outsideFile();
    symlinkSync(outside, scriptPath());
    const linked = scripts.digest(MIRA);
    writeFileSync(outside, 'other synthetic content');

    expect(linked).not.toBe(before);
    expect(scripts.digest(MIRA)).toBe(linked);
  });

  it('§3.2: writing replaces a link at setup.sh instead of writing through it', () => {
    const outside = outsideFile();
    symlinkSync(outside, scriptPath());

    scripts.write(MIRA, 'apt-get install -y jq\n');

    expect(scripts.read(MIRA)).toEqual({ content: 'apt-get install -y jq\n', state: 'ok' });
    expect(Bun.file(outside).size).toBe('synthetic database'.length);
  });

  it('§3.4: refuses a sparse 20 GiB script at once instead of reading it', () => {
    writeFileSync(scriptPath(), '');
    truncateSync(scriptPath(), 20 * 1024 ** 3);
    const started = performance.now();

    expect(scripts.digest(MIRA)).toBe(SCRIPT_TOO_LARGE);
    expect(scripts.read(MIRA)).toEqual({ content: '', state: 'too-large' });
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('§3.4: accepts an agent script of exactly 1 MiB', () => {
    writeFileSync(scriptPath(), 'a'.repeat(AGENT_SCRIPT_MAX_BYTES));

    expect(scripts.digest(MIRA)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('§3.4: a script that grew past 1 MiB after its size was read counts as too large', () => {
    writeFileSync(scriptPath(), 'a'.repeat(AGENT_SCRIPT_MAX_BYTES + 1));
    const fd = openSync(scriptPath(), 'r');
    try {
      // The size seen before the agent appended to the file.
      expect(digestOpenScript(fd, 10)).toBe(SCRIPT_TOO_LARGE);
    } finally {
      closeSync(fd);
    }
  });
});
