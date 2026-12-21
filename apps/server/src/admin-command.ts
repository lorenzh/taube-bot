import { issueSetupToken } from '@taube-bot/auth/server-domain';
import { loadConfig, type Clock } from '@taube-bot/platform/server-kit';
import { startDatabase } from './database';

const USAGE = 'Usage: taube-bot-admin setup-token';
const EXIT_OK = 0;
const EXIT_FAILED = 1;
const EXIT_USAGE = 2;

export interface AdminContext {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly clock: Clock;
  /** Prints one line. */
  readonly write: (line: string) => void;
}

/** `setup-token`: recovery with shell access to the host (spec §11.4, E21). */
function printSetupToken({ env, clock, write }: AdminContext): number {
  const config = loadConfig(env);
  if (!config.ok) {
    write(`Invalid configuration: ${config.issues.join('; ')}`);
    return EXIT_FAILED;
  }
  const { db, migration } = startDatabase({ ...config.value, clock });
  if (!migration.ok) {
    write(`Database not ready: ${migration.code} (${migration.migration})`);
    return EXIT_FAILED;
  }
  const { token, expiresAt } = issueSetupToken({ db, clock });
  db.$client.close();
  write(`Setup token: ${token}`);
  write(`Valid until ${expiresAt} (UTC), once.`);
  return EXIT_OK;
}

/** Runs `taube-bot-admin <command>` and returns its exit code. */
export function runAdminCommand(args: readonly string[], context: AdminContext): number {
  if (args.length === 1 && args[0] === 'setup-token') return printSetupToken(context);
  context.write(USAGE);
  return EXIT_USAGE;
}
