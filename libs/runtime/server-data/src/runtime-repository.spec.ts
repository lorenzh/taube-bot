import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { openDatabase, runMigrations, type Database } from '@taube-bot/platform/db';
import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import { AgentId } from '@taube-bot/shared/contracts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRuntimeRepository, type RuntimeRepository } from './runtime-repository';

const MIGRATIONS = join(import.meta.dir, '../../../../migrations');
const NOW = '2026-12-21T09:30:00.000Z';
const MIRA = AgentId.parse('mira');
const READY: ContainerStatus = { state: 'ready', startId: 3, subagents: [], vaultRuns: 0 };

let dataDir: string;
let db: Database;
let repository: RuntimeRepository;

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-runtime-data-'));
  db = openDatabase(join(dataDir, 'taube-bot.sqlite'));
  const migration = runMigrations(db, {
    migrationsFolder: MIGRATIONS,
    backupDir: join(dataDir, 'backup'),
    now: () => new Date(NOW),
  });
  if (!migration.ok) throw new Error(`migrations failed: ${migration.cause}`);
  repository = createRuntimeRepository(db);
});

afterEach(() => {
  db.$client.close();
  rmSync(dataDir, { recursive: true, force: true });
});

describe('runtime repository', () => {
  it('§2.4: keeps status, last activity, start and container for the restart', () => {
    repository.saveStatus(
      MIRA,
      { state: 'starting', phase: 'creating', attempt: 0, startId: 3 },
      NOW,
    );
    repository.saveStart(MIRA, 3, 'c0ffee01');
    repository.saveStatus(MIRA, READY, NOW);

    expect(repository.find(MIRA)).toEqual({
      agentId: MIRA,
      status: READY,
      lastActivityAt: NOW,
      startId: 3,
      containerId: 'c0ffee01',
      tokenHash: null,
    });
  });

  it('§8.2: finds the agent by the hash of its token until the token is revoked', () => {
    repository.saveStatus(MIRA, READY, NOW);
    repository.saveTokenHash(MIRA, 'hash-1');
    expect(repository.findByTokenHash('hash-1')?.agentId).toBe(MIRA);

    repository.saveTokenHash(MIRA, null);

    expect(repository.findByTokenHash('hash-1')).toBeUndefined();
  });
});
