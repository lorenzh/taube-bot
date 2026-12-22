import { AgentId } from '@taube-bot/shared/contracts';
import { describe, expect, it } from 'bun:test';
import { mountsFor } from './mounts';

const DATA = '/srv/taube-bot';
const research = AgentId.parse('research');
const taube = AgentId.parse('taube');

const binds = (mounts: ReturnType<typeof mountsFor>) =>
  mounts.map((mount) =>
    mount.Type === 'bind'
      ? `${mount.Source}:${mount.Target}:${mount.ReadOnly ? 'ro' : 'rw'}`
      : `tmpfs:${mount.Target}`,
  );

const OWN_MOUNTS = (id: string) => [
  `${DATA}/workspaces/${id}:/workspace:rw`,
  `${DATA}/homes/${id}:/root:rw`,
  `${DATA}/skills/${id}:/opt/taube-skills:ro`,
  `${DATA}/global:/root/.agents:ro`,
  `${DATA}/cred/codex:/root/.codex:rw`,
  `${DATA}/cred/grok:/root/.grok:rw`,
  'tmpfs:/run/taube-bot',
];

describe('mountsFor', () => {
  it('§3.2: agent role mounts only its own workspace, its home, skills and global read-only, the shared logins and the run tmpfs', () => {
    expect(binds(mountsFor({ role: 'agent', agentId: research }, DATA))).toEqual(
      OWN_MOUNTS('research'),
    );
  });

  it('§3.2: taube role mounts all workspaces read-only at /agents', () => {
    expect(binds(mountsFor({ role: 'taube', agentId: taube }, DATA))).toEqual([
      ...OWN_MOUNTS('taube'),
      `${DATA}/workspaces:/agents:ro`,
    ]);
  });

  it.each<['login-codex' | 'login-grok' | 'login-claude', string[]]>([
    ['login-codex', [`${DATA}/cred/codex:/root/.codex:rw`]],
    ['login-grok', [`${DATA}/cred/grok:/root/.grok:rw`]],
    ['login-claude', []],
  ])('§11.7: %s mounts only the credentials of its backend', (role, expected) => {
    expect(binds(mountsFor({ role }, DATA))).toEqual(expected);
  });
});
