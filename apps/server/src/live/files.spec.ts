import { test, expect } from 'bun:test';
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, linkSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { workspaceFile } from './files';
import { AgentId } from '@taube-bot/shared/contracts';

test('workspace downloads reject links, traversal and oversized files even through parent folders', async () => {
  const root = mkdtempSync(join(tmpdir(), 'live-'));
  try {
    const id = AgentId.parse('demo');
    const work = join(root, 'workspaces', id);
    mkdirSync(join(work, 'folder'), { recursive: true });
    writeFileSync(join(work, 'folder', 'file'), 'sample');
    writeFileSync(join(root, 'other'), 'outside');
    linkSync(join(root, 'other'), join(work, 'hard'));
    symlinkSync(root, join(work, 'link'));
    symlinkSync('folder/file', join(work, 'leaf'));
    writeFileSync(join(work, 'big'), new Uint8Array(8388609));
    const call = (path: string, download = true) =>
      workspaceFile({ dataDir: root, id, path, download });
    for (const value of [
      '../other',
      'link/other',
      'leaf',
      'hard',
      'big',
      '/etc/passwd',
      'folder/../hard',
      '',
    ])
      expect(call(value).status).toBe(404);
    for (const response of [call('folder/file'), call('', false), call('missing')])
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await call('folder/file').text()).toBe('sample');
    const list = (await call('', false).json()) as { entries: { name: string }[] };
    expect(list.entries.map((e: { name: string }) => e.name)).toEqual(['folder', 'big']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
