import type { ExecRequest } from '@taube-bot/platform/launcher-contracts';
import { OUTPUT_MODE, type OutputMode, type VaultRunInput } from '@taube-bot/vault/contracts';
import { definedOnly } from '../commands/defined-only';
import type { RunSecret } from './admission';

/**
 * The launcher's `exec` request (spec §5.3 step 4): argv and cwd as asked, the forwarded
 * variables, each value only in its variable or on stdin, never in argv. A binding wins over
 * a forwarded variable of the same name. Without `--stdin` the program's stdin is empty.
 */
export function execRequestOf(input: VaultRunInput, secrets: readonly RunSecret[]): ExecRequest {
  // Entries, not assignments: a variable may be named `__proto__`.
  const entries = Object.entries(definedOnly(input.forwardedEnv));
  let stdin: { stdin: string } | undefined;
  for (const { ref, value } of secrets) {
    if (ref.target.kind === 'env') entries.push([ref.target.variable, value.reveal()]);
    else stdin = { stdin: value.reveal() };
  }
  const env = Object.fromEntries(entries);
  return { argv: [...input.argv], cwd: input.cwd, env, ...stdin };
}

/** Every value the run carries, for the masker. */
export const valuesOf = (secrets: readonly RunSecret[]): string[] =>
  secrets.map(({ value }) => value.reveal());

/** `exit-code-only` when any entry used asks for it (spec §5.3 step 5, E69). */
export const outputModeOf = (secrets: readonly RunSecret[]): OutputMode =>
  secrets.some(({ outputMode }) => outputMode === OUTPUT_MODE.exitCodeOnly)
    ? OUTPUT_MODE.exitCodeOnly
    : OUTPUT_MODE.masked;
