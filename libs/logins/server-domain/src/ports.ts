import type { Backend } from '@taube-bot/logins/contracts';
import type { Database } from '@taube-bot/platform/db';
import type { LauncherClient } from '@taube-bot/platform/launcher-client';
import type { Clock } from '@taube-bot/platform/server-kit';

export type LoginLauncher = Pick<LauncherClient, 'recreate' | 'start' | 'remove' | 'exec'>;
export interface LoginOptions {
  readonly db: Database;
  readonly clock: Clock;
  readonly launcher: LoginLauncher | undefined;
  readonly cipher:
    { seal: (token: string) => Buffer; open: (bytes: Buffer) => string | undefined } | undefined;
  refresh(backend: Backend, rotate: boolean): void;
  warn?(backend: Backend): void;
}
