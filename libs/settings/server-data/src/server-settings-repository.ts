import type { Database } from '@taube-bot/platform/db';
import { eq, sql } from 'drizzle-orm';
import {
  SERVER_SETTINGS_ROW_ID,
  serverSettings,
  type ServerSettingsRow,
} from './server-settings.schema';

/** The values a save writes; the revision and ID are the repository's. */
export type ServerSettingsValues = Pick<
  ServerSettingsRow,
  'idleMinutes' | 'maxRunning' | 'memoryPerContainerMib'
>;

export interface ServerSettingsRepository {
  /** The saved row; `undefined` until the first save. */
  read(): ServerSettingsRow | undefined;
  /** Writes all values and counts the revision up in one statement; returns the saved row. */
  save(values: ServerSettingsValues, updatedAt: string): ServerSettingsRow;
}

export function createServerSettingsRepository(db: Database): ServerSettingsRepository {
  return {
    read: () =>
      db.select().from(serverSettings).where(eq(serverSettings.id, SERVER_SETTINGS_ROW_ID)).get(),
    save: (values, updatedAt) =>
      db
        .insert(serverSettings)
        .values({ id: SERVER_SETTINGS_ROW_ID, ...values, revision: 1, updatedAt })
        .onConflictDoUpdate({
          target: serverSettings.id,
          set: { ...values, revision: sql`${serverSettings.revision} + 1`, updatedAt },
        })
        .returning()
        .get(),
  };
}
