import { it, expect } from 'bun:test';
import { SkillsTool, SkillBundle } from './skills';
it('rejects scope injection, approval, shell commands and path traversal from agents', () => {
  for (const bad of [
    { action: 'approve', id: 1 },
    { action: 'list', scope: '../a' },
    { action: 'install', source: 'repo/owner; id', name: 'test' },
    { action: 'install', source: 'o/r', name: 'test', force: true },
  ])
    expect(SkillsTool.safeParse(bad).success).toBeFalse();
  const metadata = { name: 'test', source: 'o/r', ref: 'a'.repeat(40), description: 'test' };
  for (const path of ['../test', '/tmp/file', 'bad/../path', '.git/config', 'test\\dir'])
    expect(
      SkillBundle.safeParse({
        ...metadata,
        files: [
          { path: 'SKILL.md', content: 'test' },
          { path, content: '' },
        ],
      }).success,
    ).toBeFalse();
});
