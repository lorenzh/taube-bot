import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { openDatabase, runMigrations, type Database } from '@taube-bot/platform/db';
import { AgentId, RequestId } from '@taube-bot/shared/contracts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createQueueRepository, type QueueRepository } from './queue-repository';
import type { NewQueueRow } from './queue.schema';

const MIGRATIONS = join(import.meta.dir, '../../../../migrations');
const NOW = '2026-12-21T09:30:00.000Z';

let dataDir: string;
let db: Database;
let repository: QueueRepository;

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-queue-data-'));
  db = openDatabase(join(dataDir, 'taube-bot.sqlite'));
  const migration = runMigrations(db, {
    migrationsFolder: MIGRATIONS,
    backupDir: join(dataDir, 'backup'),
    now: () => new Date(NOW),
  });
  if (!migration.ok) throw new Error(`migrations failed: ${migration.cause}`);
  repository = createQueueRepository(db);
});

afterEach(() => {
  db.$client.close();
  rmSync(dataDir, { recursive: true, force: true });
});

function row(requestId: string, changes: Partial<NewQueueRow> = {}): NewQueueRow {
  return {
    requestId: RequestId.parse(requestId),
    agentId: AgentId.parse('mira'),
    kind: 'message',
    content: 'hello',
    status: 'waiting',
    feedbackSession: null,
    taubeSessionId: null,
    dueAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
    ...changes,
  };
}

describe('database guards', () => {
  it('§2.3: the database refuses a second sent entry of one agent', () => {
    repository.insert(row('first', { status: 'sent' }));

    expect(() => repository.insert(row('second', { status: 'sent' }))).toThrow(/UNIQUE/);
  });

  it('§2.3: the database refuses a feedback session on a message entry', () => {
    expect(() => repository.insert(row('first', { feedbackSession: 'chat' }))).toThrow(/CHECK/);
  });
});
