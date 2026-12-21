import type { ExecSession } from '@taube-bot/platform/launcher-client';
import {
  LAUNCHER_ERROR,
  type ExecId,
  type KillSignal,
} from '@taube-bot/platform/launcher-contracts';
import { err, ok } from '@taube-bot/shared/contracts';
import { frameQueue, type FrameQueue } from './frame-queue';
import { signalMarked } from './marked-processes';

/** The launcher marks every exec with its ID, so `kill` reaches its children too. */
export const EXEC_ID_ENV = 'TAUBE_BOT_EXEC_ID';

/** A command as it runs on this machine: argv, folder and the whole environment. */
export interface LocalCommand {
  readonly execId: ExecId;
  readonly argv: readonly string[];
  readonly cwd: string;
  readonly env: Readonly<Record<string, string>>;
  readonly stdin?: string | undefined;
}

async function pump(
  stream: ReadableStream<Uint8Array>,
  name: 'stdout' | 'stderr',
  queue: FrameQueue,
) {
  const decoder = new TextDecoder();
  for await (const chunk of stream) {
    const data = decoder.decode(chunk, { stream: true });
    if (data !== '') queue.push({ type: 'output', stream: name, data });
  }
}

/** Kills the exec's processes by its marker, like the launcher's kill script. */
export const killExec = async (execId: ExecId, signal: KillSignal = 'TERM') => {
  await signalMarked({ name: EXEC_ID_ENV, value: execId }, `SIG${signal}`);
  return ok(undefined);
};

/**
 * Starts the command as a local process and gives it as an exec session of the launcher
 * client: output frames as they come, then `exit` with the exit code (128 + signal number for
 * a killed process, as Docker reports it). Without `stdin` the process reads end-of-file.
 */
export function spawnExec(command: LocalCommand, signal?: AbortSignal): ExecSession {
  const child = Bun.spawn([...command.argv], {
    cwd: command.cwd,
    env: { ...command.env, [EXEC_ID_ENV]: command.execId },
    stdin: command.stdin === undefined ? 'ignore' : new Blob([command.stdin]),
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const queue = frameQueue(signal);
  void Promise.all([pump(child.stdout, 'stdout', queue), pump(child.stderr, 'stderr', queue)]).then(
    async () => {
      queue.push({ type: 'exit', exitCode: await child.exited });
      queue.end();
    },
  );
  return {
    execId: command.execId,
    frames: queue.frames,
    // Like the launcher for an exec without a TTY; only a login has one (spec §11.7).
    input: async () => err(LAUNCHER_ERROR.execNotFound),
    kill: (killSignal) => killExec(command.execId, killSignal),
  };
}
