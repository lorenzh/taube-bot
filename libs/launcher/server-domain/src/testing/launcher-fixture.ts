import {
  ContainerName,
  type EnsureRequest,
  type ExecFrame,
} from '@taube-bot/platform/launcher-contracts';
import {
  createDockerEngine,
  startFakeDockerEngine,
  type FakeDockerEngine,
  type FakeRoutes,
  type RecordedRequest,
} from '@taube-bot/launcher/server-data';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { createLauncher, type Launcher } from '../launcher';

// Test fixture: a launcher on a fake Docker Engine API with synthetic data.

export const GIB = 1024 * 1024 * 1024;
export const DATA_DIR = '/srv/taube-bot';
export const IMAGE_ID = 'sha256:1111111111111111';
export const EXEC_UUID = '00000000-0000-4000-8000-000000000001';
export const RESEARCH = ContainerName.parse('agent-research');

export const ENSURE_RESEARCH: EnsureRequest = {
  role: 'agent',
  limits: { memoryBytes: 3 * GIB, cpus: 2 },
  timezone: 'Europe/Berlin',
};

/** Docker of a host with 8 GiB, 4 CPUs and the agent image built. */
export const HOST_ROUTES: FakeRoutes = {
  'GET /info': { status: 200, json: { MemTotal: 8 * GIB, NCPU: 4 } },
  'GET /images/taube-bot/agent:current/json': { status: 200, json: { Id: IMAGE_ID } },
};

export interface LauncherFixture {
  readonly launcher: Launcher;
  readonly fake: FakeDockerEngine;
  readonly logLines: string[];
  /** Requests as `METHOD /path`. */
  calls(): string[];
  find(call: string): RecordedRequest | undefined;
}

let current: FakeDockerEngine | undefined;

/** Stops the fake of the last fixture; call in `afterEach`. */
export function stopFixture(): void {
  current?.stop();
  current = undefined;
}

export function launcherFixture(routes: FakeRoutes): LauncherFixture {
  const fake = startFakeDockerEngine({ ...HOST_ROUTES, ...routes });
  current = fake;
  const logLines: string[] = [];
  const logger = createLogger({
    level: 'debug',
    clock: createManualClock(new Date('2026-01-01T00:00:00Z')),
    write: (line) => logLines.push(line),
  });
  const launcher = createLauncher({
    docker: createDockerEngine(fake.socketPath),
    dataDir: DATA_DIR,
    logger,
    randomUuid: () => EXEC_UUID,
  });
  const calls = () => fake.requests.map(({ method, path }) => `${method} ${path}`);
  const find = (call: string) =>
    fake.requests.find(({ method, path }) => `${method} ${path}` === call);
  return { launcher, fake, logLines, calls, find };
}

/** A container as Docker's inspect shows it. */
export function inspected(labels: Record<string, string>, running: boolean) {
  return {
    status: 200,
    json: {
      Id: 'c-existing',
      State: { Status: running ? 'running' : 'exited', Running: running },
      Config: { Labels: labels },
    },
  };
}

export async function readFrames(frames: AsyncIterable<ExecFrame>): Promise<ExecFrame[]> {
  const read: ExecFrame[] = [];
  for await (const frame of frames) read.push(frame);
  return read;
}
