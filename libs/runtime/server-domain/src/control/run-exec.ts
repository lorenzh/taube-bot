import {
  LAUNCHER_CLIENT_ERROR,
  type ExecClientFrame,
  type ExecSession,
  type LauncherClient,
  type LauncherClientErrorCode,
} from '@taube-bot/platform/launcher-client';
import type { ContainerName, ExecRequest } from '@taube-bot/platform/launcher-contracts';
import type { Clock, Timer } from '@taube-bot/platform/server-kit';
import { err, ok, type Result } from '@taube-bot/shared/contracts';
import { KILL_GRACE_MS } from './control.constants';
import { createOutputTail } from './output-tail';

export interface ExecOutcome {
  readonly exitCode: number;
  /** The last lines of stdout and stderr together. */
  readonly output: readonly string[];
}

export interface ExecPorts {
  readonly launcher: Pick<LauncherClient, 'exec'>;
  readonly clock: Clock;
}

export interface ExecOptions {
  /** Aborting ends the command (see `runExec`). */
  readonly signal?: AbortSignal;
  /** Ends the command like an abort after this time. */
  readonly timeoutMs?: number;
  readonly outputLines: number;
}

export type ExecResult = Result<ExecOutcome, LauncherClientErrorCode>;

/**
 * Ends a command that runs too long or whose caller aborted: `kill TERM`, after a grace
 * `kill KILL`, and after another grace the connection closes, which ends the frames.
 */
function stopper(clock: Clock, session: ExecSession, stream: AbortController) {
  const timers: Timer[] = [];
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    void session.kill('TERM');
    timers.push(clock.setTimer(() => void session.kill('KILL'), KILL_GRACE_MS));
    timers.push(clock.setTimer(() => stream.abort(), 2 * KILL_GRACE_MS));
  };
  return { stop, timers };
}

function watch(
  ports: ExecPorts,
  session: ExecSession,
  stream: AbortController,
  options: ExecOptions,
) {
  const { stop, timers } = stopper(ports.clock, session, stream);
  if (options.timeoutMs !== undefined) timers.push(ports.clock.setTimer(stop, options.timeoutMs));
  options.signal?.addEventListener('abort', stop, { once: true });
  if (options.signal?.aborted === true) stop();
  return () => {
    for (const timer of timers) timer.cancel();
    options.signal?.removeEventListener('abort', stop);
  };
}

async function collect(frames: AsyncIterable<ExecClientFrame>, outputLines: number) {
  const tail = createOutputTail(outputLines);
  for await (const frame of frames) {
    if (frame.type === 'output') tail.push(frame.data);
    else if (frame.type === 'exit') return ok({ exitCode: frame.exitCode, output: tail.lines() });
    else return err(frame.code);
  }
  // Only a closed connection ends the frames without a last one.
  return err(LAUNCHER_CLIENT_ERROR.aborted);
}

/**
 * Runs a command in a container through the launcher and waits for its end (spec §8.1).
 * It always settles: after an abort or the time limit the command gets `kill TERM`, then
 * `kill KILL`, and after `2 × KILL_GRACE_MS` the server stops waiting even for a process
 * that ignores both.
 */
export async function runExec(
  ports: ExecPorts,
  name: ContainerName,
  request: ExecRequest,
  options: ExecOptions,
): Promise<ExecResult> {
  if (options.signal?.aborted === true) return err(LAUNCHER_CLIENT_ERROR.aborted);
  const stream = new AbortController();
  const opened = await ports.launcher.exec(name, request, { signal: stream.signal });
  if (!opened.ok) return opened;
  const unwatch = watch(ports, opened.value, stream, options);
  try {
    return await collect(opened.value.frames, options.outputLines);
  } finally {
    unwatch();
  }
}
