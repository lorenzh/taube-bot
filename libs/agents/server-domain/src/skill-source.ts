import {
  SkillBundle,
  SkillHit,
  SkillCommit,
  SkillSource,
  type SkillsCommand,
} from '@taube-bot/agents/contracts/skills';
import { assertPublicText, type SkillInstaller } from '@taube-bot/agents/server-data';
import { SkillError, required } from './skill-view';

function parseSource(value: string) {
  const parts = value.trim().split(/\s+/);
  if (parts.slice(0, 3).join(' ') === 'npx skills add') parts.splice(0, 3);
  const source = SkillSource.parse(
    parts
      .shift()
      ?.replace(/^https:\/\/github\.com\//, '')
      .replace(/\/$/, '')
      .replace(/\.git$/, ''),
  );
  if (!parts.length) return { source };
  if (parts.length !== 2 || parts[0] !== '--skill') throw new SkillError('invalid');
  return { source, filter: SkillHit.shape.name.parse(parts[1]) };
}
export function localBundle(input: SkillsCommand) {
  const content = required(input.content);
  assertPublicText(content);
  const header = required(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content)?.[1]);
  if (header.length > 16384) throw new SkillError('invalid');
  const data: unknown = Bun.YAML.parse(header);
  if (!data || typeof data !== 'object') throw new SkillError('invalid');
  const hit = SkillHit.parse({ ...data, source: '@local', ref: 'local' });
  if (hit.name !== input.name || !hit.description.trim()) throw new SkillError('invalid');
  return SkillBundle.parse({ ...hit, files: [{ path: 'SKILL.md', content }] });
}
export async function inspect(installer: SkillInstaller, input: SkillsCommand) {
  const { source, filter } = parseSource(required(input.source));
  if (input.name && filter && filter !== input.name) throw new SkillError('invalid');
  if (input.name && input.ref)
    return { bundle: await installer.download(source, input.ref, input.name) };
  const hits = (await installer.inspect(source, input.ref)).filter(
    (h) => !filter || h.name === filter,
  );
  if (!input.name) return { hits };
  const ref = SkillCommit.parse(hits.find((h) => h.name === input.name)?.ref);
  return { bundle: await installer.download(source, ref, input.name) };
}
