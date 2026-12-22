import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { SkillStore } from '@taube-bot/agents/server-data';
import type { SkillBundle } from '@taube-bot/agents/contracts/skills';
import { AgentId } from '@taube-bot/shared/contracts';
import { SkillError, skillView } from './skill-view';

function directory(path: string) {
  mkdirSync(path, { recursive: true });
  if (!lstatSync(path).isDirectory()) throw Error('Unsafe skills directory');
  return path;
}
function write(root: string, bundle: SkillBundle) {
  for (const file of bundle.files) {
    const destination = join(root, bundle.name, file.path);
    mkdirSync(dirname(destination), { recursive: true });
    for (let path = dirname(destination); path !== root; path = dirname(path))
      chmodSync(path, 0o755);
    writeFileSync(destination, file.content, { flag: 'wx', mode: 0o644 });
    chmodSync(destination, 0o644);
  }
}
function stage(root: string, bundles: SkillBundle[]) {
  if (bundles.length > 64) throw new SkillError('limit');
  const generation = mkdtempSync(join(root, 'revision-'));
  chmodSync(generation, 0o755);
  const link = generation + '.next';
  try {
    for (const bundle of bundles) write(generation, bundle);
    symlinkSync(basename(generation), link);
    renameSync(link, join(root, 'current'));
  } catch (error) {
    rmSync(link, { force: true });
    rmSync(generation, { recursive: true, force: true });
    throw error;
  }
  for (const old of readdirSync(root)) {
    if (/^revision-[a-zA-Z0-9]{6}(?:\.next)?$/.test(old) && old !== basename(generation))
      rmSync(join(root, old), { recursive: true, force: true });
  }
}
/** Only the server writes this tree. The launcher binds each stable parent read-only. */
export function publishSkills(dataDir: string, store: SkillStore, id: string) {
  const root = directory(join(dataDir, 'skills'));
  const agent = directory(join(root, AgentId.parse(id)));
  chmodSync(agent, 0o755);
  const active = skillView(store, id).entries.filter((e) => e.item.enabled);
  stage(
    agent,
    active.map((e) => e.bundle),
  );
}
