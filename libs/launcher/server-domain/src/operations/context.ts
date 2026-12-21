import {
  LAUNCHER_ERROR,
  type ExecFrame,
  type ExecId,
  type LauncherErrorCode,
} from '@taube-bot/platform/launcher-contracts';
import type {
  DockerEngine,
  DockerFailure,
  DockerResult,
  ExecStream,
} from '@taube-bot/launcher/server-data';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import { err, ok, type Result } from '@taube-bot/shared/contracts';

export type LauncherResult<Value> = Result<Value, LauncherErrorCode>;

/** What the operations share. */
export interface LauncherContext {
  readonly docker: DockerEngine;
  /** Host path of `DATA` (spec §3.1). */
  readonly dataDir: string;
  readonly logger: Logger;
  readonly randomUuid: () => string;
  readonly clock: Clock;
  /** Waits before each new look at an exec that Docker still reports as running. */
  readonly exitPollDelaysMs: readonly number[];
  /** Runs budget check and start one at a time, so two starts cannot both fit. */
  readonly serializeStarts: Serializer;
  /** Runs the operations on one container one at a time (spec §2.3). */
  readonly serializeContainer: <Value>(name: string, task: () => Promise<Value>) => Promise<Value>;
  /** Running execs with a TTY, for `input`. */
  readonly ttyExecs: Map<ExecId, ExecStream>;
}

/** A started exec: its frames end with `exit` or `error`. */
export interface ExecSession {
  readonly execId: ExecId;
  readonly frames: AsyncIterable<ExecFrame>;
  /** The caller went away: drop the connection; the process keeps running. */
  detach(): void;
}

/** A Docker failure as a launcher code; unexpected failures are `docker-failed`. */
export function fromDocker<Value>(
  result: DockerResult<Value>,
  codes: Partial<Record<DockerFailure, LauncherErrorCode>> = {},
): LauncherResult<Value> {
  return result.ok ? ok(result.value) : err(codes[result.code] ?? LAUNCHER_ERROR.dockerFailed);
}

export type Serializer = <Value>(task: () => Promise<Value>) => Promise<Value>;

/** Tasks run in order; a failed task does not block the next. */
export function createSerializer(): Serializer {
  let tail: Promise<unknown> = Promise.resolve();
  return (task) => {
    const run = tail.then(task, task);
    tail = run.catch(() => undefined);
    return run;
  };
}

/** One serializer per key; a key's entry goes once its last task ended. */
export function createKeyedSerializer(): LauncherContext['serializeContainer'] {
  const tails = new Map<string, Promise<unknown>>();
  return (key, task) => {
    const run = (tails.get(key) ?? Promise.resolve()).then(task, task);
    const tail = run.catch(() => undefined);
    tails.set(key, tail);
    void tail.then(() => {
      if (tails.get(key) === tail) tails.delete(key);
    });
    return run;
  };
}
