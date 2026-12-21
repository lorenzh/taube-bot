import type {
  ContainerName,
  ContainerStatus,
  EnsureRequest,
  EnsureResponse,
  ExecId,
  ExecRequest,
  HostInfo,
  KillSignal,
  LauncherEvent,
} from '@taube-bot/platform/launcher-contracts';
import type { DockerEngine } from '@taube-bot/launcher/server-data';
import { systemClock, type Clock, type Logger } from '@taube-bot/platform/server-kit';
import { randomUUID } from 'node:crypto';
import {
  createKeyedSerializer,
  createSerializer,
  type ExecSession,
  type LauncherContext,
  type LauncherResult,
} from './operations/context';
import { ensure, recreate } from './operations/ensure';
import { events } from './operations/events';
import { exec, input, kill } from './operations/exec';
import { host, removeContainer, start, status, stop } from './operations/lifecycle';

/** The launcher operations of spec §8.1. Requests are already validated. */
export interface Launcher {
  host(): Promise<LauncherResult<HostInfo>>;
  status(): Promise<LauncherResult<ContainerStatus[]>>;
  events(signal: AbortSignal): AsyncIterable<LauncherEvent>;
  ensure(name: ContainerName, request: EnsureRequest): Promise<LauncherResult<EnsureResponse>>;
  recreate(name: ContainerName, request: EnsureRequest): Promise<LauncherResult<EnsureResponse>>;
  start(name: ContainerName): Promise<LauncherResult<undefined>>;
  stop(name: ContainerName): Promise<LauncherResult<undefined>>;
  remove(name: ContainerName): Promise<LauncherResult<undefined>>;
  exec(name: ContainerName, request: ExecRequest): Promise<LauncherResult<ExecSession>>;
  input(execId: ExecId, data: string): Promise<LauncherResult<undefined>>;
  kill(execId: ExecId, signal: KillSignal): Promise<LauncherResult<undefined>>;
}

export interface LauncherOptions {
  readonly docker: DockerEngine;
  /** Host path of `DATA`; bind sources are resolved on the host. */
  readonly dataDir: string;
  readonly logger: Logger;
  /** Source of exec IDs; tests pass a fixed one. */
  readonly randomUuid?: () => string;
  readonly clock?: Clock;
  /** Waits between looks at an exec that Docker still reports as running after its output ended. */
  readonly exitPollDelaysMs?: readonly number[];
}

const EXIT_POLL_DELAYS_MS = [50, 100, 200, 400, 800] as const;

export function createLauncher(options: LauncherOptions): Launcher {
  const context: LauncherContext = {
    docker: options.docker,
    dataDir: options.dataDir,
    logger: options.logger,
    randomUuid: options.randomUuid ?? randomUUID,
    clock: options.clock ?? systemClock,
    exitPollDelaysMs: options.exitPollDelaysMs ?? EXIT_POLL_DELAYS_MS,
    serializeStarts: createSerializer(),
    serializeContainer: createKeyedSerializer(),
    ttyExecs: new Map(),
  };
  return {
    host: () => host(context),
    status: () => status(context),
    events: (signal) => events(context, signal),
    ensure: (name, request) => ensure(context, name, request),
    recreate: (name, request) => recreate(context, name, request),
    start: (name) => start(context, name),
    stop: (name) => stop(context, name),
    remove: (name) => removeContainer(context, name),
    exec: (name, request) => exec(context, name, request),
    input: (execId, data) => input(context, execId, data),
    kill: (execId, signal) => kill(context, execId, signal),
  };
}
