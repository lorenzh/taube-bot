import { expect, it } from 'bun:test';
import { SkillBundle, SkillsTool } from '@taube-bot/agents/contracts/skills';
import { systemSkills } from './system-skills';

it('bundles find-skills with current tool names and an owner approval boundary', () => {
  const skill = SkillBundle.parse(systemSkills.find((s) => s.name === 'find-skills'));
  const text = skill.files.find((f) => f.path === 'SKILL.md')?.content;
  expect(text).toStartWith(`---\nname: ${skill.name}\ndescription: ${skill.description}\n---\n`);
  for (const option of SkillsTool.options)
    expect(text).toContain('skills_' + option.shape.action.value);
  expect(text).toContain('owner approval');
  expect(text).toContain('untrusted');
});
