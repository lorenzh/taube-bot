import { err, ok } from '@taube-bot/shared/contracts';
import { join } from 'node:path';
import { LAUNCHER_CLIENT_ERROR, type LauncherClientResult } from './error-codes.constants';

/** File in the secrets directory with the secret shared with the launcher (spec §3.1). */
export const LAUNCHER_SECRET_FILE = 'launcher.secret';

/** The launcher refuses a shorter secret at start, so the same length counts here. */
export const MIN_SECRET_LENGTH = 32;

/**
 * Reads the shared secret from `<secretsDir>/launcher.secret`. The file holds one
 * line; a trailing newline is dropped. The secret never appears in the result of
 * a failure.
 */
export async function loadLauncherSecret(
  secretsDir: string,
): Promise<LauncherClientResult<string>> {
  const content = await Bun.file(join(secretsDir, LAUNCHER_SECRET_FILE))
    .text()
    .catch(() => '');
  const secret = content.trim();
  return secret.length < MIN_SECRET_LENGTH ? err(LAUNCHER_CLIENT_ERROR.secretMissing) : ok(secret);
}
