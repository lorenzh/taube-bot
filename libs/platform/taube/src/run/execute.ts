import {
  LAUNCHER_CLIENT_ERROR,
  type ExecOperations,
  type ExecSession,
  type LauncherClientErrorCode,
} from '@taube-bot/platform/launcher-client';
import { agentContainerName } from '@taube-bot/platform/launcher-contracts';
import { err, ok, type AgentId } from '@taube-bot/shared/contracts';
import { TAUBE_ERROR } from '../error-codes.constants';
import { failureDetailsOf } from '../parse/failure-details';
import { commandFailure, type Failure, type TaubeErrorCode, type TaubeResult } from '../result';
import { MAX_STDERR_CHARS } from './lines';

/**
 * Most stdout a command that is read to its end may print. The real outputs are far below:
 * the largest, `sessions list`, stays under 1 MiB. The launcher queues at most 8 MiB anyway.
 */
export const MAX_OUTPUT_CHARS = 8 * 1024 * 1024;

/** The one launcher operation the calls need; tests give it a client of the fake launcher. */
export type Launcher = Pick<ExecOperations, 'exec'>;

/** A command to run in an agent's container. */
export interface Command {
  /** The container is `agent-<agentId>`. */
  readonly agentId: AgentId;
  readonly argv: readonly string[];
  /** The prompt of a dispatch; the launcher writes it and never logs it. */
  readonly stdin?: string;
}

export function openExec(
  launcher: Launcher,
  { agentId, argv, stdin }: Command,
  signal?: AbortSignal,
): ReturnType<ExecOperations['exec']> {
  return launcher.exec(
    agentContainerName(agentId),
    { argv: [...argv], ...(stdin === undefined ? {} : { stdin }) },
    signal === undefined ? {} : { signal },
  );
}

interface Collected {
  stdout: string;
  stderr: string;
}

type Ended =
  | { readonly end: 'exit'; readonly exitCode: number; readonly text: Collected }
  | { readonly end: 'too-long' }
  | { readonly end: 'error'; readonly code: LauncherClientErrorCode };

async function collect(session: ExecSession): Promise<Ended> {
  const text: Collected = { stdout: '', stderr: '' };
  for await (const frame of session.frames) {
    if (frame.type === 'exit') return { end: 'exit', exitCode: frame.exitCode, text };
    if (frame.type === 'error') return { end: 'error', code: frame.code };
    // Only the end of stderr is kept, so it cannot grow past a few KiB either.
    text[frame.stream] = (text[frame.stream] + frame.data).slice(
      frame.stream === 'stderr' ? -MAX_STDERR_CHARS : 0,
    );
    if (text.stdout.length > MAX_OUTPUT_CHARS) return { end: 'too-long' };
  }
  return { end: 'error', code: LAUNCHER_CLIENT_ERROR.interrupted };
}

/**
 * Runs a command to its end. Exit 0 gives stdout; any other exit gives the exit code, the end
 * of stderr, where Taube explains its refusals, and the failure code of stdout's JSON. A
 * launcher failure comes back with the launcher's code. Stdout over `MAX_OUTPUT_CHARS` is `invalid-output` and the
 *  process is killed. An aborted `signal` ends the wait with `aborted`, and a launcher error
 * in the middle of the run ends it with that code; both kill it too. The result carries the
 * kill's answer.
 */
export async function runCommand(
  launcher: Launcher,
  command: Command,
  signal?: AbortSignal,
): Promise<TaubeResult<string>> {
  const opened = await openExec(launcher, command, signal);
  if (!opened.ok) return opened;
  const session = opened.value;
  const ended = await collect(session);
  if (signal?.aborted === true) return killed(session, LAUNCHER_CLIENT_ERROR.aborted);
  if (ended.end === 'error') return killed(session, ended.code);
  if (ended.end === 'too-long') return killed(session, TAUBE_ERROR.invalidOutput);
  if (ended.exitCode !== 0) {
    const { stdout, stderr } = ended.text;
    return commandFailure(ended.exitCode, stderr, failureDetailsOf(stdout));
  }
  return ok(ended.text.stdout);
}

/**
 * Fails the call and kills the process: aborting or a bad frame only close the connection,
 * and a process over the cap is of no use to anyone. The answer to the kill goes on the result.
 */
async function killed(session: ExecSession, code: TaubeErrorCode): Promise<Failure> {
  return { ...err(code), kill: await session.kill() };
}
