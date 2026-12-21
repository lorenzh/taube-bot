import { openSubagents } from './index';
import { it, expect } from 'bun:test';
import type { SessionRecord } from '@losoft/taube/contract';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { TAUBE_ERROR, type SessionCall } from '@taube-bot/platform/taube';
import { AgentId, ok } from '@taube-bot/shared/contracts';
import { openRecords, type RecordRow } from '@taube-bot/subagents/server-data';
import { Lifecycle } from './lifecycle';
import type { Context } from './ports';

const startedAt = '2026-03-01T12:00:00.000Z';
const agent = AgentId.parse('research');
const selected = { model: 'example', effort: 'normal' };
function session(
  id: string,
  dispatcher: string | null,
  status: SessionRecord['status'] = 'running',
): SessionRecord {
  return {
    id,
    dispatcher,
    status,
    startedAt,
    acpSessionId: null,
    target: 'test',
    cwd: '/workspace',
    finishedAt: status === 'completed' ? startedAt : null,
    exitCode: null,
    selection: { requested: selected, confirmed: selected },
  };
}
function setup() {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: join(import.meta.dir, '../../../../migrations') });
  const records = openRecords(db);
  const clock = createManualClock(new Date(startedAt));
  const unavailable = async () => ({ ok: false, code: TAUBE_ERROR.invalidOutput }) as const;
  const feedback: RecordRow[] = [];
  const activity: boolean[] = [];
  const stopped: SessionCall[] = [];
  const ctx: Context = {
    db,
    records,
    agent,
    clock,
    logger: createLogger({ clock, level: 'error', write: () => undefined }),
    signal: new AbortController().signal,
    chain: () => 1,
    feedback: (r) => feedback.push(r),
    activity: (_, __, active) => activity.push(active),
    taube: {
      watchDeltas: unavailable,
      watchSessions: unavailable,
      listSessions: unavailable,
      readTurns: unavailable,
      stopSession: async (call) => {
        stopped.push(call);
        return unavailable();
      },
      waitForSession: async (call) =>
        ok([
          {
            ...session(call.sessionId, null, 'completed'),
            result: { text: 'x'.repeat(2500), turnNumber: 1, source: 'final' },
          },
        ]),
    },
  };
  return { ctx, records, clock, activity, feedback, stopped, lifecycle: new Lifecycle(ctx) };
}
it('§2.4: a restart reports one direct child, never its grandchild or a duplicate snapshot', async () => {
  const { ctx, lifecycle, feedback, records } = setup();
  await lifecycle.apply([
    session('main', 'taube-bot:research'),
    session('nested', 'child'),
    session('child', 'main'),
  ]);
  const after = new Lifecycle(ctx);
  const ended = [session('nested', 'child', 'completed'), session('child', 'main', 'completed')];
  await after.apply(ended);
  await after.apply(ended);
  expect(records.list(agent)).toHaveLength(2);
  expect(feedback).toHaveLength(1);
  expect(String(feedback[0]?.id)).toBe('child');
  expect(feedback[0]?.result).toHaveLength(2000);
});
it('§9.5: timeout uses the original scope and drops activity even if stop fails', async () => {
  const { clock, activity, lifecycle, stopped, records, feedback } = setup();
  await lifecycle.apply([session('run', 'agent:research', 'queued')]);
  clock.advance(7200000);
  await Bun.sleep(0);
  expect(stopped[0]?.scope).toEqual({ kind: 'dispatcher', dispatcher: 'agent:research' });
  expect(records.list(agent)[0]?.reason).toBe('stop-failed');
  expect(activity).toEqual([true, false]);
  expect(feedback).toHaveLength(0);
});
it('§2.3: container loss interrupts running children without feedback', async () => {
  const { lifecycle, records, feedback } = setup();
  await lifecycle.apply([session('child', null)]);
  lifecycle.close(true);
  expect(records.list(agent)[0]?.reason).toBe('container');
  expect(feedback).toHaveLength(0);
});
it('§2.4: missing from a complete restart snapshot ends activity without a report', async () => {
  const { lifecycle, records, feedback, ctx, activity } = setup();
  await lifecycle.apply([session('lost', null)]);
  const restarted = new Lifecycle(ctx);
  await restarted.snapshot([]);
  expect(records.list(agent)[0]?.reason).toBe('container');
  expect(activity).toEqual([true, false]);
  expect(feedback).toHaveLength(0);
});

it('§9.5: a successful user stop keeps its result and is reported only once', async () => {
  const { lifecycle, records, feedback, ctx } = setup();
  ctx.taube.stopSession = async ({ sessionId }) =>
    ok({ sessionId, status: 'interrupted' as const });
  await lifecycle.apply([session('direct', null)]);
  const [row] = records.list(agent);
  if (!row) throw Error('Missing test session');
  expect(await lifecycle.stop(row, 'user')).toBe(true);
  await lifecycle.apply([session('direct', null, 'interrupted')]);
  expect(feedback).toHaveLength(1);
  expect(feedback[0]?.reason).toBe('user');
  expect(feedback[0]?.result).toHaveLength(2000);
});

it('§9.5: two visible lists share four delta streams and expire together', async () => {
  const { lifecycle, records, ctx, clock } = setup();
  const signals: AbortSignal[] = [];
  ctx.taube.watchDeltas = async (_, signal) => {
    if (!signal) throw Error('Missing signal');
    signals.push(signal);
    await new Promise<void>((resolve) =>
      signal.addEventListener('abort', () => resolve(), { once: true }),
    );
    return { ok: false, code: TAUBE_ERROR.invalidOutput };
  };
  await lifecycle.apply(Array.from({ length: 5 }, (_, i) => session('child-' + i, null, 'queued')));
  lifecycle.views.show(records.list(agent));
  lifecycle.views.show(records.list(agent));
  expect(signals).toHaveLength(4);
  clock.advance(15000);
  expect(signals.every((s) => s.aborted)).toBe(true);
});

it('§11.1: scopes history to its owner and falls back to stored excerpts offline', async () => {
  const { ctx, lifecycle, records } = setup();
  await lifecycle.apply([
    session('main', 'taube-bot:research'),
    session('child', 'main', 'completed'),
  ]);
  const row = records.list(agent)[0];
  if (!row) throw Error('missing child');
  const service = openSubagents(ctx);
  expect(await service.detail(AgentId.parse('other'), row.id)).toBeUndefined();
  expect(await service.detail(agent, row.id)).toMatchObject({ row: { id: 'child' }, turns: null });
  const calls: SessionCall[] = [];
  ctx.taube.readTurns = async (call) => {
    calls.push(call);
    return ok({ sessionId: 'child', available: true, turns: [] });
  };
  service.connect(agent);
  expect(await service.detail(agent, row.id, true)).toMatchObject({ turns: [] });
  expect(calls).toHaveLength(0);
  expect(await service.detail(agent, row.id)).toMatchObject({ turns: [] });
  expect(calls[0]).toMatchObject({
    agentId: agent,
    sessionId: 'child',
    scope: { dispatcher: 'main' },
  });
  service.disconnect(agent);
});

it('§11.1: lists recent completions with older active sessions, and does not subscribe collapsed cards', async () => {
  const { ctx, lifecycle, clock } = setup();
  await lifecycle.apply([session('finished', null, 'completed')]);
  clock.advance(31 * 86400000);
  await lifecycle.apply([session('running', null, 'running')]);
  const service = openSubagents(ctx);
  const followed: SessionCall[] = [];
  ctx.taube.watchDeltas = async (call) => {
    followed.push(call);
    return { ok: false, code: TAUBE_ERROR.invalidOutput };
  };
  service.connect(agent);
  expect(service.list(agent, 0, { cards: true }).map((r) => String(r.id))).toEqual([
    'running',
    'finished',
  ]);
  expect(followed).toHaveLength(0);
  expect(service.list(agent, 0).map((r) => String(r.id))).toEqual(['running']);
  expect(followed).toHaveLength(1);
  service.disconnect(agent);
});
