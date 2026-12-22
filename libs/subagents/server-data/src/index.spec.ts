import { describe, it, expect } from 'bun:test';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';
import { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { openRecords, type RecordRow } from './index';

describe('§9.5 subagents', () => {
  it('keeps sessions with the same ID in separate containers apart', () => {
    const db = openMemoryDatabase();
    migrate(db, { migrationsFolder: join(import.meta.dir, '../../../../migrations') });
    const records = openRecords(db);
    const id = TaubeSessionId.parse('shared');
    const agentId = AgentId.parse('research');
    const row: RecordRow = {
      agentId,
      id,
      parentId: null,
      chatSessionId: null,
      scope: null,
      target: 'test',
      model: null,
      effort: null,
      requestId: null,
      title: 'Task',
      prompt: null,
      lastEvent: 'running',
      status: 'running',
      startedAt: '2026-01-01T00:00:00.000Z',
      endedAt: null,
      result: null,
      reason: null,
      grandchild: false,
    };
    records.save(row);
    records.save({ ...row, agentId: AgentId.parse('mail'), title: 'Other task' });
    expect(records.get(agentId, id)).toEqual(row);
    expect(records.active()).toHaveLength(2);
    expect(records.list(agentId)).toEqual([row]);
    for (let i = 0; i < 55; i++) {
      records.save({
        ...row,
        id: TaubeSessionId.parse('done-' + i),
        status: 'completed',
        endedAt: '2026-03-01T00:00:00.000Z',
        startedAt: '2026-02-01T00:00:00.000Z',
      });
    }
    const page = records.page(agentId, 0);
    expect(page).toHaveLength(50);
    expect(page[0]?.id).toBe(id);
    expect(records.page(agentId, 50)).toHaveLength(6);
  });
});

it('removes only completed children of the deleted session, including their search hits, and rejects replay', () => {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: join(import.meta.dir, '../../../../migrations') });
  const records = openRecords(db);
  const agentId = AgentId.parse('writer');
  const id = TaubeSessionId.parse('job');
  const child: RecordRow = {
    agentId,
    id,
    chatSessionId: 5,
    parentId: 'task',
    grandchild: false,
    scope: null,
    target: 'reader',
    title: 'Read',
    model: null,
    effort: null,
    requestId: null,
    prompt: null,
    lastEvent: 'running',
    status: 'running',
    startedAt: '2026-03-01T00:00:00.000Z',
    endedAt: null,
    result: null,
    reason: null,
  };
  records.save(child);
  expect(records.deleteSession(agentId, 5)).toBe(false);
  expect(records.get(agentId, id)).toEqual(child);
  const done = {
    ...child,
    status: 'completed' as const,
    endedAt: child.startedAt,
    result: 'synthetic',
  };
  records.save(done);
  records.save({ ...done, chatSessionId: 6, id: TaubeSessionId.parse('other') });
  expect(records.header(agentId, '', 5)).toHaveLength(1);
  expect(records.deleteSession(agentId, 5)).toBe(true);
  expect(records.get(agentId, id)).toBeUndefined();
  expect(records.deleted(agentId, id)).toBe(true);
  expect(records.deleted(AgentId.parse('other'), id)).toBe(false);
  expect(records.list(agentId)).toHaveLength(1);
  expect(
    db.$client
      .query("SELECT session FROM message_search WHERE message_search MATCH 'synthetic'")
      .all(),
  ).toEqual([{ session: 6 }]);
});
