// Test helpers: a migrated database and agent folders in a fresh temporary `DATA` folder.
import { openDatabase, runMigrations, type Database } from '@taube-bot/platform/db';
import { createLogger, createManualClock, type ManualClock } from '@taube-bot/platform/server-kit';
import type { AgentId } from '@taube-bot/shared/contracts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AgentsService } from './agents-service';
import { openAgents } from './open-agents';

const MIGRATIONS = join(import.meta.dir, '../../../../migrations');
export const START = new Date('2026-12-21T09:30:00.000Z');

export interface AgentsTestSetup {
  readonly dataDir: string;
  readonly db: Database;
  readonly clock: ManualClock;
  readonly service: AgentsService;
  /** Agents with a running turn, for the `isTurnRunning` port. */
  readonly runningTurns: Set<AgentId>;
  readonly startedSessions: AgentId[];
}

export function createAgentsTestSetup(): AgentsTestSetup {
  const dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-agents-'));
  const db = openDatabase(join(dataDir, 'db', 'taube-bot.sqlite'));
  const migration = runMigrations(db, {
    migrationsFolder: MIGRATIONS,
    backupDir: join(dataDir, 'backup'),
    now: () => START,
  });
  if (!migration.ok) throw new Error(`migrations failed: ${migration.cause}`);
  const clock = createManualClock(START);
  const runningTurns = new Set<AgentId>();
  const startedSessions: AgentId[] = [];
  const service = openAgents({
    maxSessions: 4,
    startNewSession: (id) => startedSessions.push(id),
    db,
    dataDir,
    clock,
    logger: createLogger({ level: 'error', clock, write: () => undefined }),
    isTurnRunning: (id) => runningTurns.has(id),
  });
  return { dataDir, db, clock, service, runningTurns, startedSessions };
}

export function removeAgentsTestSetup({ dataDir, db }: AgentsTestSetup): void {
  db.$client.close();
  rmSync(dataDir, { recursive: true, force: true });
}
