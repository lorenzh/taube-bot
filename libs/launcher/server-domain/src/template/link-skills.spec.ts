import { expect, it } from 'bun:test';
import {
  mkdirSync,
  mkdtempSync,
  readlinkSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  readFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const script = resolve(import.meta.dir, '../../../../../images/agent/link-skills.mjs');
const start = (cwd: string, home: string) =>
  expect(Bun.spawnSync([process.execPath, script, cwd, home], { cwd }).exitCode).toBe(0);
const target = '/opt/taube-skills/current';
it.skipIf(process.platform !== 'linux')(
  'links the read-only skill generation at startup, preserving local skills and symlinks',
  () => {
    const root = mkdtempSync(join(tmpdir(), 'skills-links-'));
    try {
      const workspace = join(root, 'workspace');
      mkdirSync(workspace);
      const home = join(root, 'home');
      mkdirSync(home);
      const external = join(root, 'external');
      mkdirSync(external);
      symlinkSync(external, join(workspace, '.agents'));
      mkdirSync(join(workspace, '.claude'));
      const local = join(workspace, '.claude', 'skills');
      writeFileSync(local, 'existing');
      start(workspace, home);
      expect(readdirSync(external)).toEqual([]);
      expect(readdirSync(home)).toEqual(['.claude']);
      expect(readlinkSync(join(home, '.claude', 'skills'))).toBe(target);
      expect(readFileSync(local, 'utf8')).toBe('existing');
      expect(readlinkSync(join(workspace, '.grok', 'skills'))).toBe(target);
      rmSync(join(workspace, '.agents'));
      rmSync(local);
      start(workspace, home);
      start(workspace, home);
      for (const backend of ['.agents', '.claude', '.grok']) {
        expect(readlinkSync(join(workspace, backend, 'skills'))).toBe(target);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);
