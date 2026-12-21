import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkBindSources } from './bind-sources';

let root: string;
let data: string;
let outside: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'bind-sources-'));
  data = join(root, 'data');
  outside = join(root, 'host');
  for (const folder of ['workspaces/research', 'homes/research', 'global']) {
    mkdirSync(join(data, folder), { recursive: true });
  }
  mkdirSync(join(outside, 'evil'), { recursive: true });
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const check = (...folders: string[]) =>
  checkBindSources(
    data,
    folders.map((folder) => join(data, folder)),
  );

describe('checkBindSources', () => {
  it('§8.5: accepts bind sources that are real directories below DATA', async () => {
    expect(await check('workspaces/research', 'homes/research', 'global')).toEqual({
      ok: true,
      value: undefined,
    });
  });

  it('§8.5: rejects a workspace that is a symlink, e.g. to the host root', async () => {
    symlinkSync('/', join(data, 'workspaces', 'evil'));

    expect(await check('workspaces/evil')).toEqual({ ok: false, code: 'launcher.mount-rejected' });
  });

  it('§8.5: rejects a bind source below a symlinked parent', async () => {
    rmSync(join(data, 'homes'), { recursive: true });
    symlinkSync(outside, join(data, 'homes'));

    expect(await check('homes/evil')).toEqual({ ok: false, code: 'launcher.mount-rejected' });
  });

  it('§8.5: rejects a file in place of a directory', async () => {
    writeFileSync(join(data, 'workspaces', 'notes'), 'synthetic');

    expect(await check('workspaces/notes')).toEqual({ ok: false, code: 'launcher.mount-rejected' });
  });

  it('§8.5: refuses a missing directory instead of letting Docker create it', async () => {
    expect(await check('workspaces/new-agent')).toEqual({
      ok: false,
      code: 'launcher.mount-missing',
    });
  });
});
