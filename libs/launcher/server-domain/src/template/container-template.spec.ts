import { ContainerName } from '@taube-bot/platform/launcher-contracts';
import { AgentId } from '@taube-bot/shared/contracts';
import { describe, expect, it } from 'bun:test';
import { configHash, containerBody, type TemplateInput } from './container-template';

const GIB = 1024 * 1024 * 1024;
const INPUT: TemplateInput = {
  name: ContainerName.parse('agent-research'),
  placement: { role: 'agent', agentId: AgentId.parse('research') },
  limits: { memoryBytes: 2 * GIB, cpus: 2 },
  claudeToken: 'synthetic-claude-token',
  timezone: 'Europe/Berlin',
  dataDir: '/srv/taube-bot',
};

describe('containerBody', () => {
  it('§8.1: uses the local image, network agents, --init, memory equal to swap and no privileges', () => {
    const body = containerBody(INPUT);

    expect(body).toMatchObject({
      Image: 'taube-bot/agent:current',
      Hostname: 'agent-research',
      HostConfig: {
        NetworkMode: 'agents',
        Memory: 2 * GIB,
        MemorySwap: 2 * GIB,
        NanoCpus: 2_000_000_000,
        Init: true,
        Privileged: false,
        CapAdd: [],
        SecurityOpt: ['no-new-privileges'],
        PidsLimit: 1024,
      },
    });
    expect(Object.keys(body.HostConfig)).not.toContain('PortBindings');
    expect(JSON.stringify(body)).not.toContain('docker.sock');
  });

  it('§8.4: never sets NanoCpus 0, which Docker reads as no limit', () => {
    const body = containerBody({ ...INPUT, limits: { memoryBytes: 2 * GIB, cpus: 1e-10 } });

    expect(body.HostConfig.NanoCpus).toBe(100_000_000);
  });

  it('§3.2: passes time zone, Claude token and agent ID as environment', () => {
    expect(containerBody(INPUT).Env).toEqual([
      'TZ=Europe/Berlin',
      'CLAUDE_CODE_OAUTH_TOKEN=synthetic-claude-token',
      'TAUBE_BOT_AGENT_ID=research',
    ]);
  });

  it('§11.7: a login container idles until the login command runs through exec', () => {
    const body = containerBody({
      ...INPUT,
      name: ContainerName.parse('login-codex'),
      placement: { role: 'login-codex' },
      claudeToken: undefined,
    });

    expect(body.Cmd).toEqual(['sleep', 'infinity']);
    expect(body.Env).toEqual(['TZ=Europe/Berlin']);
  });
});

describe('configHash', () => {
  const hash = configHash(containerBody(INPUT), 'sha256:image-1');

  it.each([
    ['image ID', configHash(containerBody(INPUT), 'sha256:image-2')],
    [
      'Claude token',
      configHash(containerBody({ ...INPUT, claudeToken: 'other' }), 'sha256:image-1'),
    ],
    [
      'limits',
      configHash(
        containerBody({ ...INPUT, limits: { memoryBytes: 3 * GIB, cpus: 2 } }),
        'sha256:image-1',
      ),
    ],
    [
      'time zone',
      configHash(containerBody({ ...INPUT, timezone: 'Europe/London' }), 'sha256:image-1'),
    ],
  ])('§3.3: changes with the %s', (_change, changed) => {
    expect(changed).not.toBe(hash);
  });
});
