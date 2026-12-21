// Test helpers: the queue on a migrated database file, which a test can reopen like a restart.
import { openDatabase, runMigrations, type Database } from '@taube-bot/platform/db';
import { createManualClock, type ManualClock } from '@taube-bot/platform/server-kit';
import type { QueueEntry } from '@taube-bot/queue/contracts';
import { AgentId, TaubeSessionId, type Result } from '@taube-bot/shared/contracts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openQueue } from './open-queue';
import type { EnqueueInput } from './enqueue';
import type { QueueService } from './queue-service';

const MIGRATIONS = join(import.meta.dir, '../../../../migrations');
export const START = new Date('2026-12-21T09:30:00.000Z');
export const MIRA = AgentId.parse('mira');
export const JONAS = AgentId.parse('jonas');

export interface QueueTestSetup {
  readonly dataDir: string;
  readonly clock: ManualClock;
  db: Database;
  queue: QueueService;
}

function open(dataDir: string): Database {
  const db = openDatabase(join(dataDir, 'db', 'taube-bot.sqlite'));
  const migration = runMigrations(db, {
    migrationsFolder: MIGRATIONS,
    backupDir: join(dataDir, 'backup'),
    now: () => START,
  });
  if (!migration.ok) throw new Error(`migrations failed: ${migration.cause}`);
  return db;
}

export function createQueueTestSetup(): QueueTestSetup {
  const dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-queue-'));
  const clock = createManualClock(START);
  const db = open(dataDir);
  return { dataDir, clock, db, queue: openQueue({ db, clock }) };
}

/** Closes the database and opens it again, as a server restart does. */
export function restart(setup: QueueTestSetup): void {
  setup.db.$client.close();
  setup.db = open(setup.dataDir);
  setup.queue = openQueue({ db: setup.db, clock: setup.clock });
}

export function removeQueueTestSetup({ dataDir, db }: QueueTestSetup): void {
  db.$client.close();
  rmSync(dataDir, { recursive: true, force: true });
}

export function valueOf<Value>(result: Result<Value, string>): Value {
  if (!result.ok) throw new Error(result.code);
  return result.value;
}

let runs = 0;

/** A Taube session ID as `taube dispatch --detach` reports it at registration. */
export function newTaubeSessionId(): TaubeSessionId {
  runs += 1;
  return TaubeSessionId.parse(`run-${runs}`);
}

/** Claims the agent's next entry while the container runs and attaches its Taube run. */
export function startTurn(queue: QueueService, agentId: AgentId): QueueEntry {
  const entry = queue.claimNext(agentId, { containerRunning: true });
  if (entry === undefined) throw new Error('no entry due');
  return valueOf(queue.attachSession(entry.requestId, newTaubeSessionId()));
}

/** Starts the agent's next turn and ends it as done; returns the entry. */
export function runNextTurn(queue: QueueService, agentId: AgentId): QueueEntry {
  return valueOf(queue.markDone(startTurn(queue, agentId).requestId));
}

/** Adds an entry that must be accepted. */
export function enqueued(queue: QueueService, input: EnqueueInput): QueueEntry {
  return valueOf(queue.enqueue(input));
}
