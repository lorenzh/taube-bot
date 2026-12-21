import { type LauncherEvent } from '@taube-bot/platform/launcher-contracts';
import { describe, expect, it } from 'bun:test';
import { LAUNCHER_CLIENT_ERROR } from './error-codes.constants';
import type { EventItem } from './operations/events';
import { createManualClock } from '@taube-bot/platform/server-kit';
import { lines, streamResponse } from './testing/fake-launcher';
import { useFakeLauncher } from './testing/use-fake-launcher';

const CREATED: LauncherEvent = {
  type: 'create',
  name: 'agent-research' as LauncherEvent['name'],
  role: 'agent',
  time: '2026-01-01T10:00:00.000Z',
};
const DIED: LauncherEvent = {
  ...CREATED,
  type: 'die',
  time: '2026-01-01T10:05:00.000Z',
  exitCode: 137,
};

async function collect(items: AsyncIterable<EventItem>): Promise<EventItem[]> {
  const all: EventItem[] = [];
  for await (const item of items) all.push(item);
  return all;
}

describe('launcher client: events', () => {
  const startFake = useFakeLauncher();

  it('§2.2: events arrive as typed values, also when a line splits across chunks', async () => {
    const [first = '', second = ''] = lines(CREATED, DIED);
    const { client } = startFake({
      events: () =>
        streamResponse([first.slice(0, 20), first.slice(20) + second.slice(0, 5), second.slice(5)]),
    });

    const opened = await client.events();

    expect(opened.ok && (await collect(opened.value))).toEqual([
      { ok: true, value: CREATED },
      { ok: true, value: DIED },
    ]);
  });

  it('§2.2: a malformed line ends the stream with invalid-response', async () => {
    let closed = false;
    const { client } = startFake({
      events: () =>
        streamResponse([...lines(CREATED), 'not json\n', ...lines(DIED)], {
          hold: true,
          onCancel: () => (closed = true),
        }),
    });

    const opened = await client.events();

    expect(opened.ok && (await collect(opened.value))).toEqual([
      { ok: true, value: CREATED },
      { ok: false, code: LAUNCHER_CLIENT_ERROR.invalidResponse },
    ]);
    await Bun.sleep(20);
    expect(closed).toBe(true);
  });

  it('§2.2: a broken connection ends the stream with unreachable; the caller reconnects', async () => {
    const { client } = startFake({
      events: () => streamResponse(lines(CREATED), { breakAfter: true }),
    });

    const opened = await client.events();

    expect(opened.ok && (await collect(opened.value))).toEqual([
      { ok: true, value: CREATED },
      { ok: false, code: LAUNCHER_CLIENT_ERROR.unreachable },
    ]);
  });

  it('§2.2: aborting the signal ends the iteration without an error', async () => {
    const { client } = startFake({
      events: () => streamResponse(lines(CREATED), { hold: true }),
    });
    const controller = new AbortController();
    const opened = await client.events({ signal: controller.signal });

    const seen: EventItem[] = [];
    for await (const item of opened.ok ? opened.value : []) {
      seen.push(item);
      controller.abort();
    }

    expect(seen).toEqual([{ ok: true, value: CREATED }]);
  });

  it('§8.1: a wrong secret fails before the stream opens', async () => {
    const { client } = startFake({}, { secret: 'a-secret-the-launcher-does-not-know' });

    expect(await client.events()).toEqual({ ok: false, code: 'launcher.unauthorized' });
  });

  it('§2.2: a quiet host is no timeout: the stream may stay silent longer than the time limit', async () => {
    const clock = createManualClock(new Date('2026-01-01T00:00:00Z'));
    let firstEvent = (): void => undefined;
    const quiet = new Promise<void>((resolve) => (firstEvent = resolve));
    const { client } = startFake(
      { events: () => streamResponse(lines(CREATED), { firstChunkGate: quiet }) },
      { timeoutMs: 30_000, clock },
    );

    const opening = client.events();
    await Bun.sleep(20);
    clock.advance(10 * 60_000);
    firstEvent();
    const opened = await opening;

    expect(opened.ok && (await collect(opened.value))).toEqual([{ ok: true, value: CREATED }]);
  });
});
