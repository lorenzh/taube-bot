import { it, expect } from 'bun:test';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';
import { createManualClock } from '@taube-bot/platform/server-kit';
import { AgentId, RequestId } from '@taube-bot/shared/contracts';
import { RoutineInput } from '@taube-bot/routines/contracts';
import { openRoutines } from './index';

const agent = AgentId.parse('research');
const hour = 3600000;
function setup() {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: join(import.meta.dir, '../../../../migrations') });
  const clock = createManualClock(new Date('2026-03-01T06:00:00Z'));
  const calls: string[] = [];
  const alerts: string[] = [];
  const links: (RequestId | undefined)[] = [];
  const service = openRoutines({
    db,
    clock,
    timezone: 'Europe/Berlin',
    completed: () => undefined,
    enqueue: () => RequestId.parse(crypto.randomUUID()),
    wake: (id) => calls.push(id),
    notify: (_, text, id) => {
      alerts.push(text);
      links.push(id);
    },
  });
  function add(schedule = '0 8 * * *') {
    const input = RoutineInput.parse({
      schedule,
      prompt: 'Daily',
      name: 'Morning',
      notify: 'always',
    });
    return service.command(agent, { action: 'add', input });
  }
  return { db, clock, service, calls, alerts, links, add };
}
it('§7: catches up one hour late, skips three hours late', () => {
  for (const late of [1, 3]) {
    const { service, clock, calls, add } = setup();
    add();
    clock.advance((late + 1) * hour);
    service.start();
    expect(calls).toHaveLength(late === 1 ? 1 : 0);
    expect(service.command(agent, { action: 'list' }).routines[0]?.lastStatus).toBe(
      late === 1 ? 'running' : 'skipped',
    );
  }
});
it('§7: rejects short schedules and caps each agent at ten', () => {
  const { add } = setup();
  expect(add('*/5 * * * *').error).toBe('schedule');
  for (let i = 0; i < 10; i++) expect(add().error).toBeNull();
  expect(add().error).toBe('limit');
});
it('§7: simultaneous routines are spaced and overlapping runs skipped', () => {
  const { service, clock, calls, add } = setup();
  add();
  add();
  service.start();
  clock.advance(hour);
  expect(calls).toHaveLength(1);
  clock.advance(30000);
  expect(calls).toHaveLength(2);
  clock.advance(24 * hour);
  expect(calls).toHaveLength(2);
});
it('§7: stores the result and notifies once at the end of the main turn', () => {
  const { service, clock, alerts, links, add, db } = setup();
  const id = add().routines[0]?.id ?? '';
  service.start();
  clock.advance(hour);
  const row = db.$client
    .query<{ request_id: string }, []>('SELECT request_id FROM routine_runs')
    .get();
  const request = RequestId.parse(row?.request_id);
  service.finish(request, true, 'Ready');
  service.finish(request, true, 'Ready');
  expect(alerts).toEqual(['Ready']);
  expect(links).toEqual([request]);
  expect(service.command(agent, { action: 'history', id }).history[0]?.result).toBe('Ready');
});
it('§7: history is bounded even when a pending turn spans more than fifty slots', () => {
  const { service, clock, add, calls } = setup();
  const id = add('*/15 * * * *').routines[0]?.id ?? '';
  service.start();
  clock.advance(14 * hour);
  expect(calls).toHaveLength(1);
  expect(service.command(agent, { action: 'history', id }).history).toHaveLength(50);
});
it('§7: commands and history cannot affect another agent, including after pause and resume', () => {
  const { service, add, clock, calls } = setup();
  const id = add().routines[0]?.id ?? '';
  const other = AgentId.parse('other');
  expect(service.command(other, { action: 'remove', id }).error).toBe('missing');
  expect(service.command(other, { action: 'history', id }).error).toBe('missing');
  expect(service.command(agent, { action: 'pause', id }).routines[0]?.nextRun).toBeNull();
  service.start();
  clock.advance(hour);
  expect(calls).toHaveLength(0);
  expect(
    service.command(agent, { action: 'update', id, input: { enabled: true } }).routines[0]?.nextRun,
  ).toBe('2026-03-02T07:00:00.000Z');
  service.onAgentDeleted(agent);
  expect(service.command(agent, { action: 'list' }).routines).toEqual([]);
});

it('§7: a changed server time zone replans future schedules before startup', () => {
  const { clock, add, db } = setup();
  add();
  const service = openRoutines({
    clock,
    db,
    timezone: 'UTC',
    completed: () => undefined,
    enqueue: () => undefined,
    wake: () => undefined,
    notify: () => undefined,
  });
  service.start();
  expect(service.command(agent, { action: 'list' }).routines[0]).toMatchObject({
    timezone: 'UTC',
    nextRun: '2026-03-01T08:00:00.000Z',
  });
});
it('§7: a temporary storage failure does not stop future scheduling', () => {
  const { service, clock, add, calls, db } = setup();
  add();
  service.start();
  db.$client.run(
    "CREATE TRIGGER blocked BEFORE INSERT ON routine_runs BEGIN SELECT RAISE(ABORT,'busy'); END",
  );
  clock.advance(hour);
  expect(calls).toHaveLength(0);
  db.$client.run('DROP TRIGGER blocked');
  clock.advance(60000);
  expect(calls).toHaveLength(1);
});

it('§7: a restart between queue completion and history update cannot block later runs', () => {
  const { service, clock, add, db } = setup();
  const id = add().routines[0]?.id ?? '';
  service.start();
  clock.advance(hour);
  service.close();
  const previous = db.$client
    .query<{ request_id: string }, []>('SELECT request_id FROM routine_runs')
    .get()?.request_id;
  const alerts: string[] = [];
  const restarted = openRoutines({
    clock,
    db,
    timezone: 'Europe/Berlin',
    enqueue: () => RequestId.parse(crypto.randomUUID()),
    completed: (id) => (id !== previous ? undefined : { ok: true, text: 'Ready' }),
    wake: () => undefined,
    notify: (_, text) => alerts.push(text),
  });
  restarted.start();
  expect(restarted.command(agent, { action: 'history', id }).history[0]?.status).toBe('done');
  expect(alerts).toEqual(['Ready']);
  clock.advance(24 * hour);
  expect(restarted.command(agent, { action: 'list' }).routines[0]?.lastStatus).toBe('running');
});
