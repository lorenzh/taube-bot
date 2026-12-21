import { AGENT_API_ERROR } from '@taube-bot/agent-api/contracts';
import { createApiClient } from './api-client';
import type { Command, OutcomeCommand } from './command';
import { COMMANDS } from './commands';
import { commandHelp, groupHelp, overviewHelp } from './help';
import type { Io } from './io';
import { parseArguments } from './options';
import { usageError, type Outcome } from './outcome';

const EXIT = { ok: 0, failed: 1, usage: 2 } as const;
const HELP_FLAGS = ['--help', '-h'];

type Resolved =
  | { readonly kind: 'help'; readonly text: string }
  | { readonly kind: 'command'; readonly command: Command; readonly rest: readonly string[] }
  | { readonly kind: 'unknown'; readonly message: string };

/**
 * The command a command line names: the longest path that is a prefix of its words. Words
 * after `--` belong to the program of `vault run`, so a `--help` there is the program's.
 */
function resolve(args: readonly string[]): Resolved {
  const end = args.includes('--') ? args.indexOf('--') : args.length;
  const own = args.slice(0, end);
  const wantsHelp = own.some((word) => HELP_FLAGS.includes(word));
  const words = [...own.filter((word) => !HELP_FLAGS.includes(word)), ...args.slice(end)];
  const command = COMMANDS.find(({ path }) => path.every((part, index) => words[index] === part));
  if (command !== undefined) {
    const rest = words.slice(command.path.length);
    return wantsHelp
      ? { kind: 'help', text: commandHelp(command) }
      : { kind: 'command', command, rest };
  }
  const group = COMMANDS.filter(({ path }) => path[0] === words[0]);
  if (group.length > 0 && (wantsHelp || words.length === 1)) {
    return { kind: 'help', text: groupHelp(words[0] ?? '', group) };
  }
  if (words.length === 0) return { kind: 'help', text: overviewHelp() };
  return { kind: 'unknown', message: `unknown command "${words.join(' ')}"; run ta --help` };
}

async function execute(command: OutcomeCommand, rest: readonly string[], io: Io): Promise<Outcome> {
  const args = parseArguments(rest, command.spec);
  if (!args.ok) return args;
  return command.run(args.value, createApiClient(io));
}

/** Prints the outcome as one JSON document and returns the exit code (spec §4.1). */
function report(outcome: Outcome, io: Io): number {
  if (outcome.ok) {
    io.print(JSON.stringify(outcome.value));
    return EXIT.ok;
  }
  const { message, code } = outcome.failure;
  io.print(JSON.stringify({ error: message, code }));
  return code === AGENT_API_ERROR.usage ? EXIT.usage : EXIT.failed;
}

/** Runs `ta` with the words after its name; returns the exit code. */
export async function run(args: readonly string[], io: Io): Promise<number> {
  const resolved = resolve(args);
  if (resolved.kind === 'help') {
    io.print(resolved.text);
    return EXIT.ok;
  }
  if (resolved.kind === 'unknown') return report(usageError(resolved.message), io);
  const { command, rest } = resolved;
  if (command.kind === 'stream') return command.stream(rest, io);
  return report(await execute(command, rest, io), io);
}
