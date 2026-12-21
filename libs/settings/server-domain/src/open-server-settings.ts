import type { Database } from '@taube-bot/platform/db';
import { createServerSettingsRepository } from '@taube-bot/settings/server-data';
import {
  createServerSettings,
  type ServerSettingsDependencies,
  type ServerSettingsService,
} from './server-settings-service';

export interface ServerSettingsSetup extends Omit<ServerSettingsDependencies, 'repository'> {
  readonly db: Database;
}

/** The server settings on the server's database. */
export function openServerSettings({ db, ...rest }: ServerSettingsSetup): ServerSettingsService {
  return createServerSettings({ ...rest, repository: createServerSettingsRepository(db) });
}
