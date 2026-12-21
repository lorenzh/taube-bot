import { afterEach, describe, expect, it } from 'bun:test';
import type { LauncherEvent } from '@taube-bot/platform/launcher-contracts';
import { launcherFixture, stopFixture } from '../testing/launcher-fixture';

const event = (Action: string, name: string, attributes: Record<string, string> = {}) => ({
  Type: 'container',
  Action,
  Actor: { ID: `c-${name}`, Attributes: { name, ...attributes } },
  time: 1_767_225_600,
});
const role = { 'taube-bot.role': 'agent' };

afterEach(stopFixture);

describe('events', () => {
  it('§2.2: maps create, start, die and oom of launcher containers', async () => {
    const { launcher, find } = launcherFixture({
      'GET /events': {
        status: 200,
        lines: [
          event('create', 'agent-research', role),
          event('start', 'agent-research', role),
          event('oom', 'agent-research', role),
          event('die', 'agent-research', { ...role, exitCode: '137' }),
          event('start', 'nginx'),
        ],
      },
    });

    const received: LauncherEvent[] = [];
    for await (const item of launcher.events(new AbortController().signal)) received.push(item);

    const time = '2026-01-01T00:00:00.000Z';
    expect(received).toEqual([
      { type: 'create', name: 'agent-research', role: 'agent', time },
      { type: 'start', name: 'agent-research', role: 'agent', time },
      { type: 'oom', name: 'agent-research', role: 'agent', time },
      { type: 'die', name: 'agent-research', role: 'agent', time, exitCode: 137 },
    ] as LauncherEvent[]);
    expect(JSON.parse(find('GET /events')?.query.get('filters') ?? '{}')).toEqual({
      type: ['container'],
      event: ['create', 'start', 'die', 'oom'],
      label: ['taube-bot.role'],
    });
  });
});
