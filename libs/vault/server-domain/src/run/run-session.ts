import type { ExecSession } from '@taube-bot/platform/launcher-client';
import type { Clock, Logger, Timer } from '@taube-bot/platform/server-kit';
import type { FrameChannel } from './frame-channel';
import type { OutputGate } from './output-gate';

/** How the program ended, as far as the launcher told. */
export interface SessionEnd {
  /** `undefined` when the stream ended without an exit code. */
  readonly exitCode: number | undefined;
  readonly timedOut: boolean;
}

export interface SessionOptions {
  readonly session: ExecSession;
  /** The signal the exec stream was opened with; aborting it stops the reading. */
  readonly stream: AbortController;
  readonly gate: OutputGate;
  readonly channel: FrameChannel;
  /** Aborts when the agent's `vault run` goes away (spec §5.3: "Abbruch"). */
  readonly signal: AbortSignal;
  readonly timeoutMs: number;
  /** How long to wait for the exit code after a kill before the stream is given up. */
  readonly killWaitMs: number;
  readonly clock: Clock;
  readonly logger: Logger;
}

/**
 * Kills the program once, at the time limit or when the agent leaves (spec §5.3). If the
 * launcher reports no end within `killWaitMs`, the stream is dropped, so a run always ends.
 */
function createKiller(options: SessionOptions) {
  const timers: Timer[] = [];
  let killing: Promise<void> | undefined;
  const kill = (): Promise<void> => {
    killing ??= options.session.kill('KILL').then((result) => {
      if (!result.ok) options.logger.warn('vault run kill failed', { code: result.code });
      timers.push(options.clock.setTimer(() => options.stream.abort(), options.killWaitMs));
    });
    return killing;
  };
  return {
    kill,
    after: (delayMs: number, then: () => void) =>
      timers.push(options.clock.setTimer(then, delayMs)),
    stop: async () => {
      await killing;
      for (const timer of timers) timer.cancel();
    },
  };
}

/** Reads the exec stream to its end and passes the gated output on. */
async function pump(options: SessionOptions): Promise<number | undefined> {
  let exitCode: number | undefined;
  for await (const frame of options.session.frames) {
    if (frame.type === 'output') {
      for (const output of options.gate.accept(frame.stream, frame.data)) {
        options.channel.push(output);
      }
    } else if (frame.type === 'exit') {
      exitCode = frame.exitCode;
    } else {
      options.logger.warn('vault run stream failed', { code: frame.code });
    }
  }
  for (const output of options.gate.end()) options.channel.push(output);
  return exitCode;
}

/** Runs one exec session to its end: output, time limit, abort and kill. */
export async function runSession(options: SessionOptions): Promise<SessionEnd> {
  const killer = createKiller(options);
  let timedOut = false;
  killer.after(options.timeoutMs, () => {
    timedOut = true;
    void killer.kill();
  });
  const onAbort = () => void killer.kill();
  options.signal.addEventListener('abort', onAbort, { once: true });
  if (options.signal.aborted) onAbort();
  try {
    const exitCode = await pump(options);
    return { exitCode, timedOut };
  } finally {
    options.signal.removeEventListener('abort', onAbort);
    await killer.stop();
  }
}
