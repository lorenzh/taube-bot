import type { Command } from './command';
import { COMMANDS } from './commands';
import type { OptionSpec } from './options';

const usageOf = ({ path, spec }: Command): string =>
  ['ta', ...path, ...spec.positionals, ...(spec.options.length > 0 ? ['[OPTIONS]'] : [])].join(' ');

const optionLine = ({ name, value, repeatable, description }: OptionSpec): string => {
  const flag = value === undefined ? `--${name}` : `--${name} ${value}`;
  return `  ${flag}\n      ${description}${repeatable === true ? ' May be repeated.' : ''}`;
};

const OUTPUT_NOTE = [
  'Output: one JSON document on stdout, exit code 0.',
  'Failure: {"error": "...", "code": "..."} on stdout, exit code 1 (2 for a wrong command line).',
  'The token comes from /run/taube-bot/token, the address from TAUBE_BOT_API.',
];

function listing(usage: string, commands: readonly Command[]): string {
  const width = Math.max(...commands.map((command) => usageOf(command).length));
  const lines = commands.map(
    (command) => `  ${usageOf(command).padEnd(width)}  ${command.summary}`,
  );
  return [
    'ta: the tool of an agent to the Taube Bot server.',
    '',
    `Usage: ${usage}`,
    '       ta COMMAND --help',
    '',
    'Commands:',
    ...lines,
    '',
    ...OUTPUT_NOTE,
  ].join('\n');
}

/** `ta --help`: every command with its summary. */
export const overviewHelp = (): string => listing('ta COMMAND [ARGUMENTS] [OPTIONS]', COMMANDS);

/** `ta <command> --help`. */
export function commandHelp(command: Command): string {
  return [
    `Usage: ${usageOf(command)}`,
    '',
    command.summary,
    `Who: ${command.who}.`,
    ...(command.spec.options.length > 0
      ? ['', 'Options:', ...command.spec.options.map(optionLine)]
      : []),
    '',
    ...(command.outputNote ?? OUTPUT_NOTE),
  ].join('\n');
}

/** `ta vault --help`: the commands under one word. */
export const groupHelp = (word: string, commands: readonly Command[]): string =>
  listing(`ta ${word} COMMAND [ARGUMENTS] [OPTIONS]`, commands);
