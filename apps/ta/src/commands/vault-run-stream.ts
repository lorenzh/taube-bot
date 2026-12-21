import { AGENT_API_CLIENT, AGENT_API_ERROR, errorBodyOf } from '@taube-bot/agent-api/contracts';
import {
  VAULT_ERROR,
  VAULT_RUN_FAILED_EXIT,
  VAULT_RUN_LIMITS,
  VAULT_RUN_TIMEOUT_EXIT,
  VaultRunFrame,
} from '@taube-bot/vault/contracts';
import type { Io } from '../io';
import type { Failure } from '../outcome';

/** Exit code after SIGINT, SIGTERM or SIGHUP: the server kills the program then (§5.3). */
export const INTERRUPTED_EXIT = 130;

/** `{"error", "code"}` on stderr: stdout belongs to the program. */
export function printFailure(io: Io, { code, message }: Failure, exitCode: number): number {
  io.write('stderr', `${JSON.stringify({ error: message, code })}\n`);
  return exitCode;
}

const failWith = (io: Io, code: string, exitCode = VAULT_RUN_FAILED_EXIT) =>
  printFailure(io, { code, message: errorBodyOf(code).error }, exitCode);

/** What the last frame means for `ta`'s exit code; `undefined` for an output frame. */
function handle(frame: VaultRunFrame, io: Io): number | undefined {
  if (frame.type === 'output') {
    io.write(frame.stream, frame.data);
    return undefined;
  }
  if (frame.type === 'error') return failWith(io, frame.code);
  if (frame.outputTruncated) {
    io.write('stderr', `\nvault run: output cut at ${VAULT_RUN_LIMITS.outputMaxBytes} bytes\n`);
  }
  return frame.timedOut
    ? failWith(io, VAULT_ERROR.runTimeout, VAULT_RUN_TIMEOUT_EXIT)
    : frame.exitCode;
}

/** The answer's lines as they come; the whole answer is capped like any other. */
async function* linesOf(response: Response): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let pending = '';
  let total = 0;
  for await (const chunk of response.body ?? []) {
    total += chunk.byteLength;
    if (total > AGENT_API_CLIENT.responseMaxBytes) throw new RangeError('answer too large');
    pending += decoder.decode(chunk, { stream: true });
    const parts = pending.split('\n');
    pending = parts.pop() ?? '';
    yield* parts.filter((line) => line !== '');
  }
}

function parseFrame(line: string): VaultRunFrame | undefined {
  try {
    const parsed = VaultRunFrame.safeParse(JSON.parse(line));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

async function readFrames(response: Response, io: Io): Promise<number> {
  for await (const line of linesOf(response)) {
    const frame = parseFrame(line);
    if (frame === undefined) return failWith(io, AGENT_API_ERROR.badResponse);
    const exitCode = handle(frame, io);
    if (exitCode !== undefined) return exitCode;
  }
  // The stream ended without an `exit` or `error` frame.
  return failWith(io, AGENT_API_ERROR.unreachable);
}

/**
 * Writes the program's output as it comes and returns the exit code `ta vault run` ends with:
 * the program's, 124 at the time limit, 125 when the run failed, 130 when `ta` was stopped.
 */
export async function readRunFrames(
  response: Response,
  io: Io,
  signal: AbortSignal,
): Promise<number> {
  try {
    return await readFrames(response, io);
  } catch (error) {
    if (signal.aborted) return INTERRUPTED_EXIT;
    const tooLarge = error instanceof RangeError;
    return failWith(io, tooLarge ? AGENT_API_ERROR.badResponse : AGENT_API_ERROR.unreachable);
  }
}
