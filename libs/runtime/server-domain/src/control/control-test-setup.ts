// Test helper: container control on a migrated database, real agent folders and a launcher
// client that talks to the fake launcher a spec started with `createFakeHost().handlers`.
import { CreateAgentInput } from '@taube-bot/agents/contracts';
import { openAgents, type AgentsService } from '@taube-bot/agents/server-domain';
import { openDatabase, runMigrations, type Database } from '@taube-bot/platform/db';
import type { LauncherClient } from '@taube-bot/platform/launcher-client';
import { createLogger, createManualClock, type ManualClock } from '@taube-bot/platform/server-kit';
import { openQueue, type QueueService } from '@taube-bot/queue/server-domain';
import { RuntimeSettings } from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ContainerControl } from './container-control';
import type { ForwardedEffect, StartConfig } from './control-dependencies';
import type { InitReport } from './init-report';
import { openContainerControl } from './open-container-control';

const MIGRATIONS = join(import.meta.dir, '../../../../../migrations');
export const START = new Date('2026-12-21T09:30:00.000Z');
export const MINUTE = 60_000;

export const START_CONFIG: StartConfig = {
  maxSessions: 4,
  grokSessionMode: undefined,
  timeZone: 'Europe/Berlin',
  claudeToken: undefined,
  globalInstructions: { targets: [], profiles: [], globalInstruction: 'Answer briefly.\n' },
  globalSetupScript: 'apt-get install -y jq\n',
};

export interface ControlTest {
  readonly dataDir: string;
  readonly db: Database;
  readonly agents: AgentsService;
  readonly queue: QueueService;
  readonly control: ContainerControl;
  /** Forwarded effects as `<agent>:<type>`. */
  readonly forwarded: string[];
  readonly forwardedEffects: { agentId: AgentId; effect: ForwardedEffect }[];
  readonly initReports: InitReport[];
  /** Every status change the control reported, as `<agent>:<state>`. */
  readonly statusChanges: string[];
  readonly settings: { maxRunning: number; idleMinutes: number };
  createAgent(name: string): AgentId;
}

export function createTestClock(): ManualClock {
  return createManualClock(START);
}

function openTestDatabase(dataDir: string): Database {
  const db = openDatabase(join(dataDir, 'db', 'taube-bot.sqlite'));
  const migration = runMigrations(db, {
    migrationsFolder: MIGRATIONS,
    backupDir: join(dataDir, 'backup'),
    now: () => START,
  });
  if (!migration.ok) throw new Error(`migrations failed: ${migration.cause}`);
  return db;
}

function createCodexAgent(agents: ReturnType<typeof openAgents>, name: string): AgentId {
  const created = agents.create(CreateAgentInput.parse({ name, backend: 'codex' }));
  if (!created.ok) throw new Error(created.code);
  return created.value.id;
}

interface StoredParts {
  readonly dataDir: string;
  readonly db: Database;
}

/** A control on the database and folders of `stored`: a new server process on old data. */
function openControlTest(
  launcher: LauncherClient,
  clock: ManualClock,
  { dataDir, db }: StoredParts,
): ControlTest {
  const logger = createLogger({ level: 'error', clock, write: () => undefined });
  const settings = { maxRunning: 2, idleMinutes: 20 };
  const forwardedEffects: ControlTest['forwardedEffects'] = [];
  const initReports: InitReport[] = [];
  const statusChanges: string[] = [];
  const agents = openAgents({
    db,
    dataDir,
    clock,
    logger,
    isTurnRunning: (id) => control.isTurnRunning(id),
  });
  const queue = openQueue({ db, clock });
  const control: ContainerControl = openContainerControl({
    ...{ db, dataDir, launcher, queue, clock, logger },
    findAgent: (id) => {
      const agent = agents.get(id);
      return agent.ok ? agent.value : undefined;
    },
    settings: () => RuntimeSettings.parse(settings),
    startConfig: () => START_CONFIG,
    onEffect: (agentId, effect) => void forwardedEffects.push({ agentId, effect }),
    onInitReport: (_, report) => void initReports.push(report),
    onStatusChange: (agentId, status) => void statusChanges.push(`${agentId}:${status.state}`),
  });
  const parts = { dataDir, db, agents, queue, control, settings };
  return {
    ...parts,
    ...{ forwardedEffects, initReports, statusChanges },
    get forwarded() {
      return forwardedEffects.map(({ agentId, effect }) => `${agentId}:${effect.type}`);
    },
    createAgent: (name) => createCodexAgent(agents, name),
  };
}

export function createControlTest(launcher: LauncherClient, clock: ManualClock): ControlTest {
  const dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-control-'));
  return openControlTest(launcher, clock, { dataDir, db: openTestDatabase(dataDir) });
}

/**
 * The server restarts: the old control ends without stopping anything, and a new one opens
 * on the same database; the containers keep running behind the launcher (spec §2.4).
 */
export function restartControlTest(
  old: ControlTest,
  launcher: LauncherClient,
  clock: ManualClock,
): ControlTest {
  old.control.close();
  return openControlTest(launcher, clock, old);
}

export function removeControlTest({ control, db, dataDir }: ControlTest): void {
  control.close();
  db.$client.close();
  rmSync(dataDir, { recursive: true, force: true });
}

/** Waits for work that runs over HTTP against the fake launcher. */
export async function waitFor(condition: () => boolean, what = 'condition'): Promise<void> {
  for (let tries = 0; tries < 1500; tries += 1) {
    if (condition()) return;
    await Bun.sleep(2);
  }
  throw new Error(`timed out waiting for ${what}`);
}

/** Lets pending HTTP answers and promise callbacks run. */
export const settle = (): Promise<void> => Bun.sleep(30);
