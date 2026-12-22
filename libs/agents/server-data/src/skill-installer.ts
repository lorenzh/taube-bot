import { SkillHit, SkillBundle } from '@taube-bot/agents/contracts/skills';

export interface SkillInstaller {
  search(query: string): Promise<SkillHit[]>;
  inspect(source: string, ref?: string): Promise<SkillHit[]>;
  download(source: string, ref: string, name: string): Promise<SkillBundle>;
}

async function post(body: unknown): Promise<unknown> {
  const response = await fetch('http://localhost/jobs', {
    unix: '/run/skills/installer.sock',
    method: 'POST',
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(55000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error('Skill installer unavailable or request rejected');
  return response.json();
}

export function createSkillInstaller(): SkillInstaller {
  return {
    search: async (query) => SkillHit.array().parse(await post({ action: 'search', query })),
    inspect: async (source, ref) =>
      SkillHit.array().parse(await post({ action: 'inspect', source, ref })),
    download: async (source, ref, name) => {
      const bundle = SkillBundle.parse(await post({ action: 'download', source, ref, name }));
      if (bundle.source !== source || bundle.ref !== ref || bundle.name !== name)
        throw new Error('Unexpected skill');
      return bundle;
    },
  };
}
