import type { ExecRequest } from '@taube-bot/platform/launcher-contracts';
import { EXEC_TIMEOUT_MS, INIT_TIMEOUT_MS } from './control.constants';
import { WRITE_TOKEN_ARGV } from './container-tokens';
import { parseInitReport, WAIT_FOR_INIT_ARGV } from './init-report';
import { runExec, type ExecResult } from './run-exec';
import type { StartContext } from './start-contexts';
import type { StartEnv, StartStep } from './start-steps';
import { taubeConfigCommands } from './taube-config';

/** Phase lines and Taube's short answers fit in this. */
const OUTPUT_LINES = 50;

function exec(
  { deps }: StartEnv,
  context: StartContext,
  request: ExecRequest,
  timeoutMs: number,
): Promise<ExecResult> {
  const { launcher, clock } = deps;
  const options = { signal: context.signal, timeoutMs, outputLines: OUTPUT_LINES };
  return runExec({ launcher, clock }, context.name, request, options);
}

const succeeded = (result: ExecResult) => result.ok && result.value.exitCode === 0;

/** Waits for the start script's `init-done` and passes its report on (spec §2.2, §3.3). */
export const waitForInit: StartStep = async (env, context) => {
  const result = await exec(env, context, { argv: [...WAIT_FOR_INIT_ARGV] }, INIT_TIMEOUT_MS);
  const report = succeeded(result) && result.ok ? parseInitReport(result.value.output) : undefined;
  if (report === undefined) return 'container';
  env.deps.onInitReport(context.agentId, report);
  return undefined;
};

/** A new token for this start, written on stdin, never in argv or env (spec §8.2). */
export const writeToken: StartStep = async (env, context) => {
  const token = env.tokens.issue(context.agentId);
  const request = { argv: [...WRITE_TOKEN_ARGV], stdin: token };
  if (succeeded(await exec(env, context, request, EXEC_TIMEOUT_MS))) return undefined;
  env.tokens.revoke(context.agentId);
  return 'container';
};

/** `taube config set …` before the setup (spec §3.4, §10.2). */
export const configureTaube: StartStep = async (env, context) => {
  env.progress(context, 'taube-config');
  for (const argv of taubeConfigCommands(context.config)) {
    if (!succeeded(await exec(env, context, { argv }, EXEC_TIMEOUT_MS))) return 'taube-config';
  }
  return undefined;
};
