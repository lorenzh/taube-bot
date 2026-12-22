import { SkillHit, type SkillBundle } from '@taube-bot/agents/contracts/skills';
import type { Dirent } from 'node:fs';
import { lstat, readFile, readdir, realpath } from 'node:fs/promises';
import { join } from 'node:path';

type Candidate = SkillHit & { directory: string };
const secretName =
  /^(?:credentials?|secrets?|tokens?|id_rsa|id_ed25519|auth)(?:\.|$)|\.(?:pem|p12|pfx|key|env)$/i;
const credential =
  /(?:\bbearer\s+|(?:password|api[_-]?key|token|secret)\s*[:=]\s*['"]?)[a-zA-Z0-9._+/=-]{16,}/i;
const secretText =
  /-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|sk-|xox[baprs]-)[a-zA-Z0-9_-]{20,}|AKIA[A-Z0-9]{16}|https?:\/\/[^/\s]+:[^/\s]+@/i;

export function assertPublicText(value: string) {
  if (value.includes('\0') || secretText.test(value) || credential.test(value))
    throw new Error('Unsafe skill content');
}

async function textFile(path: string): Promise<string> {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > 131072)
    throw new Error('Unsafe skill file');
  const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
    await readFile(path),
  );
  assertPublicText(content);
  return content;
}

function unsafePath(name: string) {
  return name.startsWith('.') || name.includes('\\') || secretName.test(name);
}

function includeEntry(catalog: boolean, entry: Dirent) {
  if (catalog) return !entry.name.startsWith('.') && !entry.isSymbolicLink();
  if (unsafePath(entry.name)) throw new Error('Unsafe skill path');
  return true;
}

async function walk(root: string, catalog: boolean) {
  const paths: string[] = [];
  const pending = [''];
  let count = 0;
  for (const base of pending) {
    for (const entry of await readdir(join(root, base), { withFileTypes: true })) {
      if (!includeEntry(catalog, entry)) continue;
      const path = join(base, entry.name);
      count++;
      if (count > 20000 || path.length > 512) throw new Error('Repository too large');
      if (entry.isDirectory()) pending.push(path);
      else if (entry.isFile()) paths.push(path);
      else throw new Error('Unsupported file type');
    }
  }
  return paths.sort();
}

export async function readSkillFiles(root: string): Promise<SkillBundle['files']> {
  if ((await realpath(root)) !== root) throw new Error('Indirect skill directory');
  const paths = await walk(root, false);
  if (paths.length > 100) throw new Error('Too many files');
  const files = [];
  let size = 0;
  for (const path of paths) {
    const content = await textFile(join(root, path));
    size += Buffer.byteLength(content);
    if (size > 524288) throw new Error('Skill too large');
    files.push({ path, content });
  }
  return files;
}

async function metadata(path: string, source: string, ref: string) {
  const markdown = await textFile(path);
  const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(markdown)?.[1];
  if (!header || header.length > 16384) return;
  const data: unknown = Bun.YAML.parse(header);
  if (!data || typeof data !== 'object') return;
  const hit = SkillHit.safeParse({ ...data, source, ref });
  return hit.data;
}

export async function inspectCheckout(
  root: string,
  source: string,
  ref: string,
): Promise<Candidate[]> {
  const paths = (await walk(root, true)).filter(
    (path) => path === 'SKILL.md' || path.endsWith('/SKILL.md'),
  );
  if (paths.length > 256) throw new Error('Too many skills');
  const candidates: Candidate[] = [];
  for (const path of paths) {
    const file = join(root, path);
    const hit = await metadata(file, source, ref);
    if (!hit) continue;
    if (candidates.some((other) => other.name === hit.name))
      throw new Error('Duplicate skill name');
    candidates.push({ ...hit, directory: join(file, '..') });
  }
  return candidates;
}
