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
