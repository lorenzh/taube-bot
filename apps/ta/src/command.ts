import type { ApiClient } from './api-client';
import type { Io } from './io';
import type { Outcome } from './outcome';
import type { ArgumentSpec, ParsedArguments } from './options';

/** Who may call a command, as spec §4.2 lists it; the server decides, the help only says. */
export const WHO = { everyAgent: 'every agent', taubeOnly: 'only the agent Taube' } as const;

interface CommandInfo {
  /** The words after `ta`, e.g. `['vault', 'get']`. */
  readonly path: readonly string[];
  readonly summary: string;
  readonly who: (typeof WHO)[keyof typeof WHO];
  readonly spec: ArgumentSpec;
  /** How the command reports, for `ta <command> --help`; the JSON note when not given. */
  readonly outputNote?: readonly string[];
}

/** A command that prints one JSON document (spec §4.1). */
export interface OutcomeCommand extends CommandInfo {
  readonly kind?: undefined;
  run(args: ParsedArguments, api: ApiClient): Promise<Outcome>;
}

/** A command that streams a program's output and ends with its exit code (`vault run`). */
export interface StreamCommand extends CommandInfo {
  readonly kind: 'stream';
  /** `rest` are the words after the command's path, `--` and the program included. */
  stream(rest: readonly string[], io: Io): Promise<number>;
}

export type Command = OutcomeCommand | StreamCommand;
