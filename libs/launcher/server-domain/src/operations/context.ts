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
import type { Logger } from '@taube-bot/platform/server-kit';
import { err, ok, type Result } from '@taube-bot/shared/contracts';

export type LauncherResult<Value> = Result<Value, LauncherErrorCode>;

/** What the operations share. */
export interface LauncherContext {
  readonly docker: DockerEngine;
  /** Host path of `DATA` (spec §3.1). */
  readonly dataDir: string;
  readonly logger: Logger;
  readonly randomUuid: () => string;
  /** Runs budget check and start one at a time, so two starts cannot both fit. */
  readonly serialize: <Value>(task: () => Promise<Value>) => Promise<Value>;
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

/** Calls of one task run in order; a failed task does not block the next. */
export function createSerializer(): LauncherContext['serialize'] {
  let tail: Promise<unknown> = Promise.resolve();
  return (task) => {
    const run = tail.then(task, task);
    tail = run.catch(() => undefined);
    return run;
  };
}
