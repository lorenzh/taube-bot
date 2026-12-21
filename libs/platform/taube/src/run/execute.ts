import {
  LAUNCHER_CLIENT_ERROR,
  type ExecOperations,
  type ExecSession,
  type LauncherClientErrorCode,
} from '@taube-bot/platform/launcher-client';
import { agentContainerName } from '@taube-bot/platform/launcher-contracts';
import { err, ok, type AgentId } from '@taube-bot/shared/contracts';
import { commandFailure, type TaubeResult } from '../result';
import { MAX_STDERR_CHARS } from './lines';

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

async function collect(
  session: ExecSession,
): Promise<
  | { readonly end: 'exit'; readonly exitCode: number; readonly text: Collected }
  | LauncherClientErrorCode
> {
  const text: Collected = { stdout: '', stderr: '' };
  for await (const frame of session.frames) {
    if (frame.type === 'output') {
      text[frame.stream] += frame.data;
    } else if (frame.type === 'exit') {
      return { end: 'exit', exitCode: frame.exitCode, text };
    } else {
      return frame.code;
    }
  }
  return LAUNCHER_CLIENT_ERROR.interrupted;
}

/**
 * Runs a command to its end. Exit 0 gives stdout; any other exit gives the exit code and
 * the end of stderr, because Taube explains its refusals there. A launcher failure comes
 * back with the launcher's code.
 */
export async function runCommand(
  launcher: Launcher,
  command: Command,
  signal?: AbortSignal,
): Promise<TaubeResult<string>> {
  const opened = await openExec(launcher, command, signal);
  if (!opened.ok) return opened;
  const ended = await collect(opened.value);
  if (typeof ended === 'string') return err(ended);
  if (ended.exitCode !== 0) {
    return commandFailure(ended.exitCode, ended.text.stderr.slice(-MAX_STDERR_CHARS));
  }
  return ok(ended.text.stdout);
}
