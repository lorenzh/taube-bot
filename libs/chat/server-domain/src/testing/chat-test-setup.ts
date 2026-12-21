import { openDatabase, runMigrations, type Database } from '@taube-bot/platform/db';
import { createLogger, createManualClock, type ManualClock } from '@taube-bot/platform/server-kit';
import { openQueue } from '@taube-bot/queue/server-domain';
import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import { AgentId, ok } from '@taube-bot/shared/contracts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ChatAgent } from '../chat-dependencies';
import { openChat } from '../open-chat';
import { createFakeRuntime } from './fake-runtime';
import { createFakeTaube, type FakeTaube, type FakeTaubeOptions } from './fake-taube';

const MIGRATIONS = join(import.meta.dir, '../../../../../migrations');
export const START = new Date('2026-12-21T09:00:00.000Z');
export const AGENT = AgentId.parse('research');
export const READY: ContainerStatus = { state: 'ready', startId: 1, subagents: [], vaultRuns: 0 };

function migratedDatabase(dataDir: string): Database {
  const db = openDatabase(join(dataDir, 'taube-bot.sqlite'));
  const migration = runMigrations(db, {
    migrationsFolder: MIGRATIONS,
    backupDir: join(dataDir, 'backup'),
    now: () => START,
  });
  if (!migration.ok) throw new Error(`migrations failed: ${migration.cause}`);
  return db;
}

export interface ChatTestOptions {
  readonly taube?: FakeTaubeOptions;
  readonly status?: ContainerStatus;
  readonly agent?: Partial<ChatAgent>;
  /** `false`: the server runs without a launcher. */
  readonly containersAvailable?: boolean;
}

interface ChatParts {
  readonly dataDir: string;
  readonly db: Database;
  readonly clock: ManualClock;
  readonly fake: FakeTaube;
}

/** The chat on `parts` with the real queue and a fake runtime. */
function openChatTest({ dataDir, db, clock, fake }: ChatParts, options: ChatTestOptions) {
  const logger = createLogger({ level: 'error', clock, write: () => undefined });
  const queue = openQueue({ db, clock });
  const runtime = createFakeRuntime(options.status ?? READY);
  const agents = new Map<AgentId, ChatAgent>([
    [
      AGENT,
      {
        id: AGENT,
        backend: 'codex',
        model: null,
        effort: null,
        workingMode: 'self',
        idleMinutes: null,
        ...options.agent,
      },
    ],
  ]);
  const published: { type: string; payload: unknown }[] = [];
  const chat = openChat({
    ...{ db, queue, clock, logger, runtime: runtime.runtime, taube: fake.taube },
    findAgent: (agentId) => agents.get(agentId),
    idleMinutesOf: (agent) => agent.idleMinutes ?? 20,
    grokSessionMode: () => undefined,
    publish: (type, payload) => ok(published.push({ type, payload })),
    containersAvailable: () => options.containersAvailable ?? true,
  });
  runtime.connect(chat.onRuntimeEffect);
  return {
    ...{ chat, queue, clock, fake, runtime, agents, published, dataDir, db },
    close() {
      db.$client.close();
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

/** The chat on a migrated database with the real queue, a fake Taube and a fake runtime. */
export function setupChat(options: ChatTestOptions = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-chat-'));
  const db = migratedDatabase(dataDir);
  const fake = createFakeTaube(options.taube);
  return openChatTest({ dataDir, db, clock: createManualClock(START), fake }, options);
}

/**
 * The server restarts: the old process's Taube calls end without an answer, and a new chat
 * opens on the same database with a clock that goes on from the old one. Taube's runs live
 * on in the container (spec §2.4).
 */
export function restartChat(old: ChatTest, options: Omit<ChatTestOptions, 'taube'> = {}) {
  old.fake.disconnect();
  const clock = createManualClock(old.clock.now());
  return openChatTest({ dataDir: old.dataDir, db: old.db, clock, fake: old.fake }, options);
}

export type ChatTest = ReturnType<typeof setupChat>;

/** Waits until `check` holds, letting the chat's promises run. */
export async function until(check: () => boolean, rounds = 500): Promise<void> {
  for (let round = 0; round < rounds && !check(); round += 1) await Bun.sleep(0);
  if (!check()) throw new Error('condition not reached');
}
