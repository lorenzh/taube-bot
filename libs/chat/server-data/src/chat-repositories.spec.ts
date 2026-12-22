import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { openDatabase, runMigrations, type Database } from '@taube-bot/platform/db';
import { AgentId, RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createChatMessageRepository, type ChatMessageRepository } from './chat-message-repository';
import type { NewChatMessageRow } from './chat-messages.schema';
import { createChatSessionRepository, type ChatSessionRepository } from './chat-session-repository';

const MIGRATIONS = join(import.meta.dir, '../../../../migrations');
const NOW = '2026-12-21T09:30:00.000Z';
const AGENT = AgentId.parse('research');

let dataDir: string;
let db: Database;
let sessions: ChatSessionRepository;
let messages: ChatMessageRepository;

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-chat-data-'));
  db = openDatabase(join(dataDir, 'taube-bot.sqlite'));
  const migration = runMigrations(db, {
    migrationsFolder: MIGRATIONS,
    backupDir: join(dataDir, 'backup'),
    now: () => new Date(NOW),
  });
  if (!migration.ok) throw new Error(`migrations failed: ${migration.cause}`);
  sessions = createChatSessionRepository(db);
  messages = createChatMessageRepository(db);
});

afterEach(() => {
  db.$client.close();
  rmSync(dataDir, { recursive: true, force: true });
});

function answer(chatSessionId: number, requestId: string, turnNumber: number): NewChatMessageRow {
  return {
    agentId: AGENT,
    chatSessionId,
    role: 'agent',
    kind: 'message',
    requestId: RequestId.parse(requestId),
    text: 'Done.',
    status: 'complete',
    abortReason: null,
    errorCode: null,
    tools: [],
    omittedTools: 0,
    taubeSessionId: TaubeSessionId.parse('run-1'),
    turnNumber,
    createdAt: NOW,
  };
}

describe('chat repositories', () => {
  it('§9.4: stores an answer once per Taube session ID and turn number', () => {
    const session = sessions.insertSession({ agentId: AGENT, backend: 'codex', startedAt: NOW });

    const first = messages.insert(answer(session.id, 'req-1', 1));
    const again = messages.insert(answer(session.id, 'req-1', 1));
    const otherEntrySameTurn = messages.insert(answer(session.id, 'req-2', 1));

    expect(first?.text).toBe('Done.');
    expect(again).toBeUndefined();
    expect(otherEntrySameTurn).toBeUndefined();
    expect(messages.newestFirst({ agentId: AGENT, limit: 50 })).toHaveLength(1);
  });

  it('§2.4: finds the runs of a queue entry by request ID before Taube named a session', () => {
    const session = sessions.insertSession({ agentId: AGENT, backend: 'claude', startedAt: NOW });
    const queueRequestId = RequestId.parse('req-1');
    sessions.insertRun({
      chatSessionId: session.id,
      agentId: AGENT,
      queueRequestId,
      taubeRequestId: queueRequestId,
      taubeSessionId: null,
      startId: 1,
      ended: false,
      createdAt: NOW,
    });

    expect(sessions.runsOfEntry(queueRequestId)).toMatchObject([
      { taubeRequestId: 'req-1', taubeSessionId: null, ended: false },
    ]);
  });
});
it('§9.5: maps a parent run to its original chain and only for its owner', () => {
  const first = sessions.insertSession({ agentId: AGENT, backend: 'codex', startedAt: NOW });
  const req = RequestId.parse('r1');
  const id = TaubeSessionId.parse('old-run');
  sessions.insertRun({
    chatSessionId: first.id,
    agentId: AGENT,
    queueRequestId: req,
    taubeRequestId: req,
    taubeSessionId: id,
    startId: 1,
    ended: true,
    createdAt: NOW,
  });
  sessions.closeSessions(AGENT, NOW);
  sessions.insertSession({ agentId: AGENT, backend: 'codex', startedAt: NOW });
  expect(sessions.chainOf(AGENT, id)).toBe(first.id);
  expect(sessions.chainOf(AgentId.parse('mail'), id)).toBeUndefined();
});

it('backfills historical boundaries with the same agent isolation as new inserts', async () => {
  const other = AgentId.parse('analysis');
  const session = (agentId: AgentId) =>
    sessions.insertSession({ agentId, backend: 'codex', startedAt: NOW });
  const a = session(AGENT);
  const b = session(AGENT);
  const c = session(other);
  for (const [index, row] of [a, c, a, b, a].entries()) {
    messages.insert({ ...answer(row.id, 'req-' + index, index + 1), agentId: row.agentId });
  }
  const ids = [1, 2, 3, 4, 5];
  const before = sessions.sections(AGENT, ids);
  expect(before).toEqual([
    { id: 1, title: 'Done.', previousMessageId: null },
    { id: 4, title: 'Done.', previousMessageId: null },
    { id: 5, title: 'Done.', previousMessageId: 3 },
  ]);
  // Restore the pre-migration state on this isolated test database.
  db.$client.exec('DROP TRIGGER chat_section_start; DROP TABLE chat_sections;');
  db.$client.exec(await Bun.file(join(MIGRATIONS, '0020_square_clea.sql')).text());
  expect(sessions.sections(AGENT, ids)).toEqual(before);
  expect(sessions.sections(other, ids)).toEqual([
    { id: 2, title: 'Done.', previousMessageId: null },
  ]);
  sessions.deleteSession(AGENT, a.id);
  expect(sessions.sections(AGENT, ids)).toEqual([
    { id: 4, title: 'Done.', previousMessageId: null },
  ]);
});
