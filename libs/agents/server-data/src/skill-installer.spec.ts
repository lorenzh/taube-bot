import { afterEach, beforeEach, expect, it } from 'bun:test';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspectCheckout, readSkillFiles } from './skill-installer-files';
import { parseJob, searchResults, handle } from './skill-installer-service';

const source = 'example/repo';
const ref = 'a'.repeat(40);
const content = '---\nname: test-one\ndescription: Hello world\n---\n# Hello\n';
let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'skill-test-'));
  await writeFile(join(root, 'SKILL.md'), content);
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

it('inspects a repository and reads only regular UTF-8 files', async () => {
  expect(await inspectCheckout(root, source, ref)).toEqual([
    { name: 'test-one', description: 'Hello world', source, ref, directory: root },
  ]);
  expect(await readSkillFiles(root)).toEqual([{ path: 'SKILL.md', content }]);
});

it('rejects links even within the candidate', async () => {
  await symlink('SKILL.md', join(root, 'link'));
  await expect(readSkillFiles(root)).rejects.toThrow();
});

it('rejects duplicate names', async () => {
  await mkdir(join(root, 'nested'));
  await writeFile(join(root, 'nested', 'SKILL.md'), content);
  await expect(inspectCheckout(root, source, ref)).rejects.toThrow();
});

it.each(['.env', 'credentials.json', 'client.pem', '..\\other'])(
  'rejects unsafe file %s',
  async (name) => {
    await writeFile(join(root, name), 'sample');
    await expect(readSkillFiles(root)).rejects.toThrow();
  },
);

it.each([
  Buffer.from([255]),
  Buffer.from([0]),
  Buffer.alloc(131073, 65),
  Buffer.from('-----BEGIN PRIVATE KEY-----'),
])('rejects binary, oversized and sensitive files', async (data) => {
  await writeFile(join(root, 'file'), data);
  await expect(readSkillFiles(root)).rejects.toThrow();
});

it('rejects arbitrary URLs, CLI switches and moving download refs', () => {
  for (const invalid of ['https://example.test/a', '-option/path', 'a/../b', 'a/.git']) {
    expect(() => parseJob({ action: 'inspect', source: invalid })).toThrow();
  }
  expect(() => parseJob({ action: 'download', source, ref: 'main', name: 'test-one' })).toThrow();
  expect(() => parseJob({ action: 'download', source, ref, name: '../item' })).toThrow();
  expect(() => parseJob({ action: 'search', query: 'test', cmd: 'echo' })).toThrow();
});

it('discards malformed catalog entries and supplies no fabricated revision', () => {
  const entry = { source, skillId: 'test-one', name: 'test-one' };
  expect(searchResults({ skills: [entry, { ...entry, source: '../repo' }] })).toEqual([
    { source, name: 'test-one', ref: '', description: 'test-one' },
  ]);
});

it('rejects directories that are links and never follows links during discovery', async () => {
  const pointer = join(root, 'pointer');
  await mkdir(join(root, 'real'));
  await symlink(join(root, 'real'), pointer);
  expect(await inspectCheckout(root, source, ref)).toHaveLength(1);
  await expect(readSkillFiles(pointer)).rejects.toThrow();
});

it('rejects large bundles before invoking the installer', async () => {
  for (let n = 0; n < 4; n++) await writeFile(join(root, String(n)), Buffer.alloc(131072, 65));
  await expect(readSkillFiles(root)).rejects.toThrow();
});

it('rejects bundles over a hundred files', async () => {
  for (let n = 0; n < 100; n++) await writeFile(join(root, String(n)), 'test');
  await expect(readSkillFiles(root)).rejects.toThrow();
});

it('rejects credential-like search terms', () => {
  expect(() => parseJob({ action: 'search', query: 'ghp_' + 'a'.repeat(36) })).toThrow();
});

it('rejects concurrent jobs, keeps health available and frees the slot after failure', async () => {
  const request = () => new Request('http://localhost/jobs', { method: 'POST', body: '{' });
  const pending = handle(request());
  const busy = handle(request());
  expect((await busy).status).toBe(429);
  expect((await handle(new Request('http://localhost/health'))).status).toBe(200);
  expect((await pending).status).toBe(422);
  const retry = await handle(request());
  expect(retry.status).toBe(422);
  expect(await retry.text()).toBe('');
});

it.each(['app\0name', 'password=' + 'A'.repeat(32), 'Bearer ' + 'T'.repeat(32)])(
  'blocks sensitive or invalid catalog input',
  (query) => {
    expect(() => parseJob({ action: 'search', query })).toThrow();
  },
);
