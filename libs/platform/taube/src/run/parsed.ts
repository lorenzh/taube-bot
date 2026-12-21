import type { ParseResult } from '../parse/json';
import type { TaubeResult } from '../result';
import { runCommand, type Command, type Launcher } from './execute';

/** Runs a command to its end and parses stdout; a failed command comes back as it is. */
export async function runParsed<Value>(
  launcher: Launcher,
  command: Command,
  parse: (stdout: string) => ParseResult<Value>,
  signal?: AbortSignal,
): Promise<TaubeResult<Value>> {
  const output = await runCommand(launcher, command, signal);
  return output.ok ? parse(output.value) : output;
}
