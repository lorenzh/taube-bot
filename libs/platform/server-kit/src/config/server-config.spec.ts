import { describe, expect, it } from 'bun:test';
import { SERVER_KIT_ERROR } from '../error-codes.constants';
import { loadConfig } from './server-config';

const PRODUCTION_ENV = { NODE_ENV: 'production', AGENT_SUBNET: '172.20.0.0/16' };

describe('loadConfig', () => {
  it('§3.1, §8.2: uses the documented defaults when nothing is set', () => {
    const result = loadConfig({});

    expect(result).toEqual({
      ok: true,
      value: {
        environment: 'development',
        dataDir: '/srv/taube-bot',
        secretsDir: '/etc/taube-bot/secrets',
        port: 8080,
        agentPort: 8081,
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
      LOG_LEVEL: 'debug',
    });

    expect(result).toEqual({
      ok: true,
      value: {
        environment: 'production',
        dataDir: '/data',
        secretsDir: '/secrets',
        port: 9000,
        agentPort: 9001,
        agentSubnet: '172.20.0.0/16',
        publicOrigin: 'https://bot.example.com',
        logLevel: 'debug',
      },
    });
  });

  it('§8.2: treats an empty variable like an unset one', () => {
    const result = loadConfig({ PORT: '', AGENT_SUBNET: '' });

    expect(result.ok && result.value.port).toBe(8080);
  });

  it('§8.2: refuses to start in production without AGENT_SUBNET', () => {
    const result = loadConfig({ NODE_ENV: 'production' });

    expect(result).toEqual({
      ok: false,
      code: SERVER_KIT_ERROR.configInvalid,
      issues: ['AGENT_SUBNET: required in production'],
    });
  });

  it('§8.2: rejects a subnet that is not a CIDR', () => {
    const result = loadConfig({ AGENT_SUBNET: '172.20.0.1' });

    expect(!result.ok && result.issues).toEqual(['AGENT_SUBNET: not a CIDR such as 172.20.0.0/16']);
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
