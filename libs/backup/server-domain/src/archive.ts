import { Database } from 'bun:sqlite';
import { chmod, link, lstat, mkdir, mkdtemp, readdir, rm, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const TREES = ['workspaces', 'homes', 'global', 'cred'];
const WEEK = 7 * 24 * 60 * 60 * 1000;
const TIMEOUT = 60 * 60 * 1000;
const MANAGED = /^nightly-(\d{13})\.tar$/;
async function directory(path: string) {
  const entry = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (entry && !entry.isDirectory()) throw new Error('Invalid archive root');
  return !!entry;
}
async function snapshot(data: string, stage: string) {
  const source = join(data, 'db', 'taube-bot.sqlite');
  if (!(await directory(join(data, 'db'))) || !(await lstat(source)).isFile())
    throw new Error('Missing database');
  await mkdir(join(stage, 'db'), { mode: 0o700 });
  const db = new Database(source, { readonly: true });
  try {
    db.run('PRAGMA busy_timeout=5000');
    db.run('VACUUM INTO ?', [join(stage, 'db', 'taube-bot.sqlite')]);
  } finally {
    db.close();
  }
}
async function archive(data: string, stage: string) {
  const trees: string[] = [];
  for (const name of TREES) if (await directory(join(data, name))) trees.push(name);
  const file = join(stage, 'snapshot.tar');
  const child = Bun.spawn(
    [
      'tar',
      '--create',
      '--file',
      file,
      '--exclude=.cache',
      '--exclude=node_modules',
      '-C',
      stage,
      'db',
      '-C',
      data,
      ...trees,
    ],
    {
      env: { PATH: '/usr/bin:/bin' },
      stdin: 'ignore',
      stdout: 'ignore',
      stderr: 'ignore',
      timeout: TIMEOUT,
    },
  );
  if ((await child.exited) !== 0) throw new Error('Archive failed');
  await chmod(file, 0o600);
  return file;
}
async function expire(folder: string, stamp: number) {
  for (const name of await readdir(folder)) {
    const match = MANAGED.exec(name);
    if (!match || Number(match[1]) > stamp - WEEK) continue;
    const path = join(folder, name);
    if ((await lstat(path)).isFile()) await unlink(path);
  }
}
export async function backup(dataDir: string, now: Date) {
  const data = resolve(dataDir);
  const folder = join(data, 'backup');
  if (!(await directory(folder))) await mkdir(folder, { mode: 0o700 });
  const stage = await mkdtemp(join(folder, '.nightly-'));
  try {
    await snapshot(data, stage);
    const file = await archive(data, stage);
    const stamp = now.getTime();
    const destination = join(folder, 'nightly-' + stamp + '.tar');
    await link(file, destination);
    await expire(folder, stamp);
    return destination;
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
