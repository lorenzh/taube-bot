import { SkillBundle, SkillHit } from '@taube-bot/agents/contracts/skills';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { inspectCheckout, readSkillFiles } from './skill-installer-files';

// GNU timeout terminates the whole child process group, including Git helpers and npm children.
async function execute(home: string, cwd: string, seconds: number, argv: string[]) {
  const child = Bun.spawn(['/usr/bin/timeout', '-k', '2', String(seconds), ...argv], {
    cwd,
    stdin: 'ignore',
    stdout: 'ignore',
    stderr: 'ignore',
    env: {
      PATH: '/usr/local/bin:/usr/bin:/bin',
      HOME: home,
      GIT_TERMINAL_PROMPT: '0',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_ALLOW_PROTOCOL: 'https',
      DISABLE_TELEMETRY: '1',
      DO_NOT_TRACK: '1',
      SKILLS_NO_CONFIG: '1',
      CI: '1',
      npm_config_ignore_scripts: 'true',
    },
  });
  if ((await child.exited) !== 0) throw new Error('Installer command failed');
}

async function checkout(home: string, source: string, ref?: string) {
  const root = join(home, 'repo');
  await mkdir(root);
  const git = (seconds: number, ...args: string[]) =>
    execute(home, root, seconds, ['git', ...args]);
  await git(2, 'init', '--quiet');
  await git(
    20,
    '-c',
    'http.followRedirects=false',
    'fetch',
    '--no-tags',
    '--depth=1',
    '--no-recurse-submodules',
    `https://github.com/${source}.git`,
    ref ?? 'HEAD',
  );
  await git(5, 'checkout', '--detach', '--no-recurse-submodules', 'FETCH_HEAD');
  const resolved = (await readFile(join(root, '.git/HEAD'), 'utf8')).trim();
  if (!/^[a-f0-9]{40}$/.test(resolved) || (ref && ref !== resolved))
    throw new Error('Unexpected revision');
  await rm(join(root, '.git'), { recursive: true });
  return inspectCheckout(root, source, resolved);
}

async function install(home: string, bundle: SkillBundle) {
  const candidate = join(home, 'candidate');
  const target = join(home, 'target');
  await mkdir(target);
  await symlink('/opt/skills/node_modules', join(target, 'node_modules'));
  for (const file of bundle.files) {
    const path = join(candidate, file.path);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, file.content, { flag: 'wx' });
  }
  await execute(home, target, 12, [
    'npx',
    '--offline',
    '--yes',
    'skills',
    'add',
    candidate,
    '--skill',
    bundle.name,
    '--agent',
    'codex',
    '--copy',
    '-y',
  ]);
  const output = join(target, '.agents', 'skills', bundle.name);
  const files = await readSkillFiles(output);
  if (JSON.stringify(files) !== JSON.stringify(bundle.files))
    throw new Error('Installer changed skill');
  return bundle;
}

export async function runJob(source: string, ref?: string, name?: string) {
  const home = await mkdtemp('/tmp/installer-');
  try {
    const catalog = await checkout(home, source, ref);
    if (!name) return catalog.map((entry) => SkillHit.parse(entry));
    const selected = catalog.find((entry) => entry.name === name);
    if (!selected) throw new Error('Unknown skill');
    const files = await readSkillFiles(selected.directory);
    return await install(home, SkillBundle.parse({ ...selected, files }));
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}
