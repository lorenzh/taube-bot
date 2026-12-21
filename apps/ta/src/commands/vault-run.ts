import { AGENT_API_PATH } from '@taube-bot/agent-api/contracts';
import { FORWARDED_ENV, VAULT_RUN_FAILED_EXIT, VAULT_RUN_LIMITS } from '@taube-bot/vault/contracts';
import { createApiClient } from '../api-client';
import { WHO, type StreamCommand } from '../command';
import type { Io } from '../io';
import { parseArguments, valueOf, valuesOf, type ParsedArguments } from '../options';
import { succeed, usageError, type Outcome } from '../outcome';
import { INTERRUPTED_EXIT, printFailure, readRunFrames } from './vault-run-stream';

/** `TAUBE_DISPATCHER` names the Taube session of the caller; only the audit reads it (§5.3). */
const DISPATCHER_ENV = 'TAUBE_DISPATCHER';
const USAGE_EXIT = 2;

const SPEC = {
  positionals: [],
  options: [
    {
      name: 'env',
      value: 'VAR=ENTRY.FIELD',
      repeatable: true,
      description: 'Put the value of ENTRY.FIELD into the variable VAR of the program.',
    },
    { name: 'stdin', value: 'ENTRY.FIELD', description: 'Write the value to the program stdin.' },
    {
      name: 'timeout',
      value: 'SECONDS',
      description: `Stop the program after SECONDS (default ${VAULT_RUN_LIMITS.defaultTimeoutSeconds}, at most ${VAULT_RUN_LIMITS.maxTimeoutSeconds}).`,
    },
  ],
};

function refOf(text: string, option: string): Outcome<{ entry: string; field: string }> {
  const at = text.indexOf('.');
  if (at < 1 || at === text.length - 1)
    return usageError(`${option} needs ENTRY.FIELD, got "${text}"`);
  return succeed({ entry: text.slice(0, at), field: text.slice(at + 1) });
}

type Binding = { variable: string; entry: string; field: string };

function bindingsOf(args: ParsedArguments): Outcome<Binding[]> {
  const bindings: Binding[] = [];
  for (const pair of valuesOf(args, 'env')) {
    const at = pair.indexOf('=');
    if (at < 1) return usageError(`--env needs VAR=ENTRY.FIELD, got "${pair}"`);
    const ref = refOf(pair.slice(at + 1), '--env');
    if (!ref.ok) return ref;
    bindings.push({ variable: pair.slice(0, at), ...ref.value });
  }
  return succeed(bindings);
}

function timeoutOf(args: ParsedArguments): Outcome<number | undefined> {
  const text = valueOf(args, 'timeout');
  if (text === undefined) return succeed(undefined);
  return /^[0-9]+$/.test(text)
    ? succeed(Number(text))
    : usageError(`--timeout needs SECONDS, got "${text}"`);
}

/** The forwarded variables (spec §5.3 step 1) that are set in this process. */
function forwardedEnv(io: Io): Record<string, string> {
  const pairs: [string, string][] = [];
  for (const name of FORWARDED_ENV) {
    const value = io.env[name];
    if (value !== undefined) pairs.push([name, value]);
  }
  return Object.fromEntries(pairs);
}

/** The request body from the command line: options before `--`, the program after it. */
function bodyOf(rest: readonly string[], io: Io): Outcome<Record<string, unknown>> {
  const end = rest.indexOf('--');
  const argv = end === -1 ? [] : rest.slice(end + 1);
  if (argv.length === 0) return usageError('expected -- PROGRAM [ARG…]');
  const args = parseArguments(rest.slice(0, end), SPEC);
  if (!args.ok) return args;
  const env = bindingsOf(args.value);
  const stdinText = valueOf(args.value, 'stdin');
  const stdin = stdinText === undefined ? succeed(null) : refOf(stdinText, '--stdin');
  const timeout = timeoutOf(args.value);
  if (!env.ok) return env;
  if (!stdin.ok) return stdin;
  if (!timeout.ok) return timeout;
  return succeed({
    argv,
    cwd: io.cwd(),
    env: env.value,
    stdin: stdin.value,
    forwardedEnv: forwardedEnv(io),
    ...(timeout.value !== undefined && { timeoutSeconds: timeout.value }),
    dispatcher: io.env[DISPATCHER_ENV] ?? null,
  });
}

async function runInVault(rest: readonly string[], io: Io): Promise<number> {
  const body = bodyOf(rest, io);
  if (!body.ok) return printFailure(io, body.failure, USAGE_EXIT);
  const leave = new AbortController();
  const stopListening = io.onInterrupt(() => leave.abort());
  try {
    const request = { method: 'POST', path: AGENT_API_PATH.vaultRun, body: body.value } as const;
    const opened = await createApiClient(io).open(request, leave.signal);
    if (leave.signal.aborted) return INTERRUPTED_EXIT;
    if (!opened.ok) return printFailure(io, opened.failure, VAULT_RUN_FAILED_EXIT);
    return await readRunFrames(opened.value, io, leave.signal);
  } finally {
    stopListening();
  }
}

export const vaultRunCommand: StreamCommand = {
  kind: 'stream',
  path: ['vault', 'run'],
  summary:
    'Run a program with vault values in its environment or on its stdin; you never see a value.',
  who: WHO.everyAgent,
  spec: { ...SPEC, positionals: ['--', 'PROGRAM', '[ARG…]'] },
  outputNote: [
    'Output: the program output, masked (or none for entries on "exit code only"); exit code of the program.',
    `Failure of vault run itself: {"error": "...", "code": "..."} on stderr, exit code ${VAULT_RUN_FAILED_EXIT} (124 at the time limit, 2 for a wrong command line).`,
    'Example: ta vault run --env GH_TOKEN=github.pat -- gh pr list',
  ],
  stream: runInVault,
};
