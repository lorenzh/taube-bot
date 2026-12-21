import { beforeEach, describe, expect, it } from 'bun:test';
import { AGENT_API_ERROR, AGENT_API_LIMITS, AGENT_API_PATH } from '@taube-bot/agent-api/contracts';
import {
  createTestAgentApi,
  RESEARCH,
  type TestAgentApi,
} from '@taube-bot/agent-api/server-domain/testing';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { createTestVault } from '@taube-bot/vault/server-domain/testing';
import { createAgentApiRoutes } from './agent-api-routes';

let t: TestAgentApi<ReturnType<typeof createTestVault>>;

beforeEach(() => {
  t = createTestAgentApi(createTestVault());
});

function notify(body: string) {
  const clock = createManualClock(new Date('2026-03-01T10:00:00.000Z'));
  const logger = createLogger({ level: 'debug', clock, write: () => undefined });
  return createAgentApiRoutes({ service: t.service, logger }).request(AGENT_API_PATH.notify, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${t.tokenOf(RESEARCH)}`,
      'content-type': 'application/json',
    },
    body,
  });
}

describe('POST /notify body cap (spec §8.2)', () => {
  it('§8.2: the cap is 8 KiB, and the longest text with JSON escapes fits under it', async () => {
    const body = JSON.stringify({ text: '\u0001'.repeat(AGENT_API_LIMITS.notifyTextChars) });

    const response = await notify(body);

    expect(AGENT_API_LIMITS.notifyBodyBytes).toBe(8 * 1024);
    expect(body.length).toBeGreaterThan(3000);
    expect(body.length).toBeLessThan(AGENT_API_LIMITS.notifyBodyBytes);
    expect(response.status).toBe(200);
  });

  it('§8.2: a body over the cap is 413 and not read', async () => {
    const body = JSON.stringify({ text: 'x'.repeat(AGENT_API_LIMITS.notifyBodyBytes) });

    const response = await notify(body);

    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ code: AGENT_API_ERROR.payloadTooLarge });
    expect(t.notifications).toEqual([]);
  });
});
