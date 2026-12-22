import { describe, expect, it } from 'bun:test';
import { mountsOf, readCompose, type ComposeService } from './deploy-files';

const compose = readCompose();
const { server = {}, launcher = {}, agent = {}, skills = {} } = compose.services;
const DOCKER_SOCKET = '/var/run/docker.sock';
const SECRETS_ON_HOST = '/etc/taube-bot/secrets/';
const RUNNING = { server, launcher, skills };
/** Agents run as root and leave 0600 files in 0700 folders (spec §1.1: the server reads and writes them). */
const SERVER_CAPABILITIES = ['DAC_OVERRIDE', 'DAC_READ_SEARCH', 'FOWNER'];

const env = (service: ComposeService, name: string) => service.environment?.[name];
const subnetOf = (network: string) => compose.networks[network]?.ipam?.config?.[0]?.subnet;
const mountsSocket = (service: ComposeService) =>
  mountsOf(service).some(({ source }) => source === DOCKER_SOCKET);

describe('docker-compose.yml: services and networks (§1)', () => {
  it('§1: runs server, launcher and skills, and builds the agent image only', () => {
    expect(Object.keys(compose.services).sort()).toEqual(['agent', 'launcher', 'server', 'skills']);
    expect(agent.profiles).toEqual(['build']);
  });

  it('§1: has no nginx, which runs in its own container on the host', () => {
    expect(Object.values(compose.services).some(({ image }) => image?.includes('nginx'))).toBe(
      false,
    );
  });

  it('§1: puts the server on edge, control and agents, the launcher only on control', () => {
    expect([...(server.networks ?? [])].sort()).toEqual(['agents', 'control', 'edge']);
    expect(launcher.networks).toEqual(['control']);
  });

  it('§1: makes control internal', () => {
    expect(compose.networks['control']?.internal).toBe(true);
  });

  it('§8.1: names the agent network exactly agents, as the launcher template uses it', () => {
    expect(compose.networks['agents']?.name).toBe('agents');
  });

  it('§8.2, §11.5: gives the server the fixed subnets of edge and agents', () => {
    expect(subnetOf('edge')).toBeString();
    expect(env(server, 'EDGE_SUBNET')).toBe(subnetOf('edge'));
    expect(subnetOf('agents')).toBeString();
    expect(env(server, 'AGENT_SUBNET')).toBe(subnetOf('agents'));
  });
});

describe('docker-compose.yml: rights (§1.1, §8.5)', () => {
  it('§1.1: mounts the Docker socket only into the launcher', () => {
    const withSocket = Object.entries(compose.services)
      .filter(([, service]) => mountsSocket(service))
      .map(([name]) => name);

    expect(withSocket).toEqual(['launcher']);
  });

  it('§8.5: runs no service privileged or on the host network', () => {
    for (const service of Object.values(compose.services)) {
      expect(service.privileged).not.toBe(true);
      expect(service.network_mode).toBeUndefined();
    }
  });

  it('§8.5: publishes no port; only nginx does', () => {
    for (const service of Object.values(compose.services)) {
      expect(service.ports).toBeUndefined();
    }
  });

  it('§8.5: drops every capability and forbids new privileges', () => {
    for (const service of Object.values(RUNNING)) {
      expect(service.cap_drop).toEqual(['ALL']);
      expect(service.security_opt).toContain('no-new-privileges:true');
    }
  });

  it('§1.1: gives back only the server the file capabilities it needs for root-owned agent files', () => {
    expect([...(server.cap_add ?? [])].sort()).toEqual(SERVER_CAPABILITIES);
  });

  it('§8.5: adds no capability to any other service', () => {
    const withCapabilities = Object.entries(compose.services)
      .filter(([name, service]) => name !== 'server' && service.cap_add !== undefined)
      .map(([name]) => name);

    expect(withCapabilities).toEqual([]);
  });

  it('§1.1: runs the server as a non-root user', () => {
    expect(server.user).toMatch(/^[1-9]\d*:[1-9]\d*$/);
  });

  it('§8.1: mounts DATA into the launcher read-only at its host path', () => {
    const data = env(launcher, 'TAUBE_BOT_DATA');
    const dataMounts = mountsOf(launcher).filter(({ source }) => source === data);

    expect(data).toBeString();
    expect(dataMounts).toEqual([{ source: data ?? '', target: data ?? '', readOnly: true }]);
  });

  it('§3.2: mounts DATA into the server with cred read-only', () => {
    const data = env(server, 'TAUBE_BOT_DATA') ?? '';

    expect(mountsOf(server)).toContainEqual(expect.objectContaining({ target: data }));
    expect(mountsOf(server)).toContainEqual(
      expect.objectContaining({ target: `${data}/cred`, readOnly: true }),
    );
  });

  it('§3.1: gives the launcher only launcher.secret from /etc/taube-bot/secrets', () => {
    expect(launcher.secrets).toEqual(['launcher.secret']);
    expect(compose.secrets['launcher.secret']?.file).toBe(`${SECRETS_ON_HOST}launcher.secret`);
    expect(env(launcher, 'TAUBE_BOT_SECRETS')).toBe('/run/secrets');
  });

  it('§3.1: gives the server launcher.secret and vault.key from /etc/taube-bot/secrets', () => {
    expect([...(server.secrets ?? [])].sort()).toEqual(['launcher.secret', 'vault.key']);
    expect(compose.secrets['vault.key']?.file).toBe(`${SECRETS_ON_HOST}vault.key`);
    expect(env(server, 'TAUBE_BOT_SECRETS')).toBe('/run/secrets');
  });
});

describe('docker-compose.yml: server settings', () => {
  it('runs the server in production with a public origin', () => {
    expect(env(server, 'NODE_ENV')).toBe('production');
    expect(env(server, 'PUBLIC_ORIGIN')).toBeString();
  });

  it('§10.4: tells the server where data and migrations are', () => {
    expect(env(server, 'TAUBE_BOT_DATA')).toStartWith('/');
    expect(env(server, 'TAUBE_BOT_MIGRATIONS')).toStartWith('/');
  });
});

describe('docker-compose.yml: operation (§10.3, §14.2, §14.3)', () => {
  it('§14.3: gives server and launcher a healthcheck and a restart policy', () => {
    for (const service of Object.values(RUNNING)) {
      expect(service.healthcheck?.test?.length).toBeGreaterThan(0);
      expect(service.restart).toBe('unless-stopped');
    }
  });

  it('§10.3: builds the agent image locally as taube-bot/agent:current and never pulls it', () => {
    expect(agent.image).toBe('taube-bot/agent:current');
    expect(agent.build).toBeDefined();
    expect(agent.pull_policy).toBe('build');
  });

  it('§14.2: builds server and launcher locally and never pulls them', () => {
    for (const service of Object.values(RUNNING)) {
      expect(service.build).toBeDefined();
      expect(service.pull_policy).toBe('build');
    }
  });
});

it('isolates the installer and shares only its Unix socket with the server', () => {
  const socket = { source: 'skills-api', target: '/run/skills' };
  expect(skills.user).toEqual('10001:10001');
  expect(skills.networks).toEqual(['catalog']);
  expect(skills.secrets).toBeUndefined();
  expect(mountsOf(skills)).toEqual([{ ...socket, readOnly: false }]);
  expect(mountsOf(server)).toContainEqual({ ...socket, readOnly: true });
  expect(mountsOf(launcher).some(({ source }) => source === socket.source)).toBeFalse();
});
