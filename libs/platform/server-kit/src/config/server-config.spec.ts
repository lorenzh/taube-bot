import { describe, expect, it } from 'bun:test';
import { SERVER_KIT_ERROR } from '../error-codes.constants';
import { join } from 'node:path';
import { loadConfig } from './server-config';

const PRODUCTION_ENV = {
  NODE_ENV: 'production',
  AGENT_SUBNET: '172.20.0.0/16',
  TAUBE_BOT_MIGRATIONS: '/app/migrations',
};
const REPO_MIGRATIONS = join(import.meta.dir, '../../../../../migrations');

describe('loadConfig', () => {
  it('§3.1, §8.2: uses the documented defaults when nothing is set', () => {
    const result = loadConfig({});

    expect(result).toEqual({
      ok: true,
      value: {
        environment: 'development',
        dataDir: '/srv/taube-bot',
        secretsDir: '/etc/taube-bot/secrets',
        migrationsDir: REPO_MIGRATIONS,
        port: 8080,
        agentPort: 8081,
        launcherUrl: 'http://launcher:9000',
        logLevel: 'info',
      },
    });
  });

  it('§3.1, §8.2: reads every variable from the environment', () => {
    const result = loadConfig({
      ...PRODUCTION_ENV,
      TAUBE_BOT_DATA: '/data',
      TAUBE_BOT_SECRETS: '/secrets',
      PORT: '9000',
      AGENT_PORT: '9001',
      PUBLIC_ORIGIN: 'https://bot.example.com/',
      LAUNCHER_URL: 'http://127.0.0.1:9100',
      LOG_LEVEL: 'debug',
    });

    expect(result).toEqual({
      ok: true,
      value: {
        environment: 'production',
        dataDir: '/data',
        secretsDir: '/secrets',
        migrationsDir: '/app/migrations',
        port: 9000,
        agentPort: 9001,
        agentSubnet: '172.20.0.0/16',
        publicOrigin: 'https://bot.example.com',
        launcherUrl: 'http://127.0.0.1:9100',
        logLevel: 'debug',
      },
    });
  });

  it('§8.2: treats an empty variable like an unset one', () => {
    const result = loadConfig({ PORT: '', AGENT_SUBNET: '' });

    expect(result.ok && result.value.port).toBe(8080);
  });

  it('§8.2: refuses to start in production without AGENT_SUBNET', () => {
    const result = loadConfig({ ...PRODUCTION_ENV, AGENT_SUBNET: undefined });

    expect(result).toEqual({
      ok: false,
      code: SERVER_KIT_ERROR.configInvalid,
      issues: ['AGENT_SUBNET: required in production'],
    });
  });

  it('§10.4: refuses to start in production without TAUBE_BOT_MIGRATIONS', () => {
    const result = loadConfig({ ...PRODUCTION_ENV, TAUBE_BOT_MIGRATIONS: undefined });

    expect(!result.ok && result.issues).toEqual(['TAUBE_BOT_MIGRATIONS: required in production']);
  });

  it('§8.2: rejects a subnet that is not a CIDR', () => {
    const result = loadConfig({ AGENT_SUBNET: '172.20.0.1' });

    expect(!result.ok && result.issues).toEqual(['AGENT_SUBNET: not a CIDR such as 172.20.0.0/16']);
  });

  it('§8.1: rejects a launcher URL with a path', () => {
    const result = loadConfig({ LAUNCHER_URL: 'http://launcher:9000/api' });

    expect(!result.ok && result.issues).toEqual(['LAUNCHER_URL: must be an origin without a path']);
  });

  it('§8.2: rejects equal app and agent ports', () => {
    const result = loadConfig({ PORT: '8080', AGENT_PORT: '8080' });

    expect(!result.ok && result.issues).toEqual(['AGENT_PORT: must differ from PORT']);
  });

  it('§8.2: rejects a port out of range and names the variable', () => {
    const result = loadConfig({ PORT: '70000' });

    expect(!result.ok && result.issues.map((issue) => issue.split(':')[0])).toEqual(['PORT']);
  });
});
