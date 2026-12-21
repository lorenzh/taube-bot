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
