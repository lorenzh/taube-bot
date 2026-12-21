import type { ExecFrame, ExecId } from '@taube-bot/platform/launcher-contracts';
import type { ExecStream } from '@taube-bot/launcher/server-data';
import type { LauncherContext } from './context';

/** Turns output bytes into text per stream; a character split across chunks stays whole. */
function createTextDecoders() {
  const decoders = { stdout: new TextDecoder(), stderr: new TextDecoder() };
  return (stream: 'stdout' | 'stderr', data: Uint8Array): string =>
    decoders[stream].decode(data, { stream: true });
}

interface FrameSource {
  readonly context: LauncherContext;
  readonly execId: ExecId;
  readonly dockerExecId: string;
  readonly stream: ExecStream;
  readonly onEnd: () => void;
}

const sleep = ({ clock }: LauncherContext, ms: number): Promise<void> =>
  new Promise((resolve) => clock.setTimer(resolve, ms));

/**
 * The exit code once Docker reports it. Docker may still show the exec as
 * running for a moment after the connection closed, so it looks again after
 * each delay; afterwards the code is unknown.
 */
async function exitCode(source: FrameSource): Promise<number | undefined> {
  const { context, dockerExecId } = source;
  for (const delayMs of [0, ...context.exitPollDelaysMs]) {
    if (delayMs > 0) await sleep(context, delayMs);
    const ended = await context.docker.inspectExec(dockerExecId);
    if (!ended.ok) return undefined;
    if (!ended.value.Running && ended.value.ExitCode !== null) return ended.value.ExitCode;
  }
  return undefined;
}

async function lastFrame(source: FrameSource): Promise<ExecFrame> {
  if (source.stream.overflowed()) {
    source.context.logger.warn('exec output overflow', { execId: source.execId });
    return { type: 'error', code: 'launcher.exec-output-overflow' };
  }
  const code = await exitCode(source);
  return code === undefined
    ? { type: 'error', code: 'launcher.docker-failed' }
    : { type: 'exit', exitCode: code };
}

/**
 * The frames of one exec: `started`, the output, then `exit` with the code that
 * Docker reports once the process ended, or `error` when the output overflowed
 * or Docker cannot tell.
 */
export async function* execFrames(source: FrameSource): AsyncGenerator<ExecFrame> {
  const decode = createTextDecoders();
  try {
    yield { type: 'started', execId: source.execId };
    for await (const chunk of source.stream.output) {
      const data = decode(chunk.stream, chunk.data);
      if (data !== '') yield { type: 'output', stream: chunk.stream, data };
    }
    yield await lastFrame(source);
  } finally {
    source.onEnd();
  }
}
