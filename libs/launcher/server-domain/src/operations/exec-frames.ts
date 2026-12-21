import type { ExecFrame, ExecId } from '@taube-bot/platform/launcher-contracts';
import type { DockerEngine, ExecStream } from '@taube-bot/launcher/server-data';

/** Turns output bytes into text per stream; a character split across chunks stays whole. */
function createTextDecoders() {
  const decoders = { stdout: new TextDecoder(), stderr: new TextDecoder() };
  return (stream: 'stdout' | 'stderr', data: Uint8Array): string =>
    decoders[stream].decode(data, { stream: true });
}

interface FrameSource {
  readonly docker: DockerEngine;
  readonly execId: ExecId;
  readonly dockerExecId: string;
  readonly stream: ExecStream;
  readonly onEnd: () => void;
}

/**
 * The frames of one exec: `started`, the output, then `exit` with the code that
 * Docker reports once the process ended, or `error` when it cannot tell.
 */
export async function* execFrames(source: FrameSource): AsyncGenerator<ExecFrame> {
  const { docker, execId, dockerExecId, stream, onEnd } = source;
  const decode = createTextDecoders();
  try {
    yield { type: 'started', execId };
    for await (const chunk of stream.output) {
      const data = decode(chunk.stream, chunk.data);
      if (data !== '') yield { type: 'output', stream: chunk.stream, data };
    }
    const ended = await docker.inspectExec(dockerExecId);
    yield ended.ok && ended.value.ExitCode !== null
      ? { type: 'exit', exitCode: ended.value.ExitCode }
      : { type: 'error', code: 'launcher.docker-failed' };
  } finally {
    onEnd();
  }
}
