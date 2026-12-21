import { succeed, usageError, type Outcome } from './outcome';

/** One option of a command. Without `value` it is a switch that takes no argument. */
export interface OptionSpec {
  readonly name: string;
  /** Placeholder of its argument in the help, e.g. `NAME`. */
  readonly value?: string;
  /** May appear more than once; the values are collected in order. */
  readonly repeatable?: boolean;
  readonly description: string;
}

export interface ArgumentSpec {
  readonly options: readonly OptionSpec[];
  /** Names of the positional arguments, in order; all are required. */
  readonly positionals: readonly string[];
}

export interface ParsedArguments {
  readonly positionals: readonly string[];
  readonly options: ReadonlyMap<string, readonly string[]>;
}

const SWITCH_VALUE = 'true';

interface Cursor {
  readonly args: readonly string[];
  index: number;
}

/** The argument of an option: none for a switch, else `--name=value` or the next word. */
function argumentOf(
  option: OptionSpec,
  inline: string | undefined,
  cursor: Cursor,
): Outcome<string> {
  const flag = `--${option.name}`;
  if (option.value === undefined) {
    return inline === undefined ? succeed(SWITCH_VALUE) : usageError(`${flag} takes no argument`);
  }
  if (inline !== undefined) return succeed(inline);
  const next = cursor.args[cursor.index + 1];
  if (next === undefined) return usageError(`${flag} needs an argument ${option.value}`);
  cursor.index += 1;
  return succeed(next);
}

function takeOption(
  spec: ArgumentSpec,
  cursor: Cursor,
  options: Map<string, string[]>,
): Outcome<undefined> {
  const [flag = '', inline] = (cursor.args[cursor.index] ?? '').split(/=(.*)/s, 2);
  const option = spec.options.find(({ name }) => `--${name}` === flag);
  if (option === undefined) return usageError(`unknown option ${flag}`);
  const values = options.get(option.name) ?? [];
  if (values.length > 0 && option.repeatable !== true) return usageError(`${flag} is given twice`);
  const value = argumentOf(option, inline, cursor);
  if (!value.ok) return value;
  options.set(option.name, [...values, value.value]);
  return succeed(undefined);
}

function checkPositionals(
  positionals: readonly string[],
  expected: readonly string[],
): Outcome<undefined> {
  if (positionals.length === expected.length) return succeed(undefined);
  const names = expected.join(' ') || 'no argument';
  return usageError(`expected ${names}, got ${positionals.length} argument(s)`);
}

/**
 * Splits a command's arguments into positionals and options. `--name value` and
 * `--name=value` both work, `--` ends the options, and anything unknown is a usage error:
 * nothing is guessed (spec §4.1).
 */
export function parseArguments(
  args: readonly string[],
  spec: ArgumentSpec,
): Outcome<ParsedArguments> {
  const positionals: string[] = [];
  const options = new Map<string, string[]>();
  const cursor: Cursor = { args, index: 0 };
  for (; cursor.index < args.length; cursor.index += 1) {
    const word = args[cursor.index] ?? '';
    if (word === '--') {
      positionals.push(...args.slice(cursor.index + 1));
      break;
    }
    if (!word.startsWith('--')) {
      positionals.push(word);
      continue;
    }
    const taken = takeOption(spec, cursor, options);
    if (!taken.ok) return taken;
  }
  const checked = checkPositionals(positionals, spec.positionals);
  return checked.ok ? succeed({ positionals, options }) : checked;
}

export const valuesOf = (parsed: ParsedArguments, name: string): readonly string[] =>
  parsed.options.get(name) ?? [];

export const valueOf = (parsed: ParsedArguments, name: string): string | undefined =>
  parsed.options.get(name)?.[0];

export const isSet = (parsed: ParsedArguments, name: string): boolean => parsed.options.has(name);

/** A required option that is missing, as a usage error. */
export const requireOption = (parsed: ParsedArguments, name: string): Outcome<string> => {
  const value = valueOf(parsed, name);
  return value === undefined ? usageError(`--${name} is required`) : succeed(value);
};
