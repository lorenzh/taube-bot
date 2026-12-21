import type { ApiClient } from './api-client';
import type { Outcome } from './outcome';
import type { ArgumentSpec, ParsedArguments } from './options';

/** Who may call a command, as spec §4.2 lists it; the server decides, the help only says. */
export const WHO = { everyAgent: 'every agent', taubeOnly: 'only the agent Taube' } as const;

export interface Command {
  /** The words after `ta`, e.g. `['vault', 'get']`. */
  readonly path: readonly string[];
  readonly summary: string;
  readonly who: (typeof WHO)[keyof typeof WHO];
  readonly spec: ArgumentSpec;
  run(args: ParsedArguments, api: ApiClient): Promise<Outcome>;
}
