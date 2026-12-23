import type { Database } from '@taube-bot/platform/db';
import type { AgentId } from '@taube-bot/shared/contracts';
import { join } from 'node:path';
import { chmodSync, renameSync, writeFileSync, lstatSync, rmSync } from 'node:fs';
import * as z from 'zod';

export const LiveSettings = z
  .strictObject({
    terminal: z.boolean(),
    desktop: z.boolean(),
    browser: z.boolean(),
    computer: z.boolean().default(false),
    takeover: z.boolean(),
    resolution: z.enum(['1280x800', '1600x900', '1920x1080']),
    idleMinutes: z.int().min(1).max(60),
  })
  .refine((value) => !value.computer || value.desktop);
export type LiveSettings = z.infer<typeof LiveSettings>;
const defaults: LiveSettings = {
  terminal: true,
  desktop: true,
  browser: false,
  computer: true,
  takeover: true,
  resolution: '1280x800',
  idleMinutes: 10,
};

export function publishLiveDefaults(dataDir: string, id: AgentId) {
  publish(dataDir, id, defaults);
}

function publish(dataDir: string, id: AgentId, settings: LiveSettings) {
  const root = join(dataDir, 'skills');
  const agent = join(root, id);
  if (!lstatSync(root).isDirectory() || !lstatSync(agent).isDirectory())
    throw Error('Unsafe directory');
  const temp = join(agent, '.settings-' + crypto.randomUUID());
  writeFileSync(temp, JSON.stringify(settings), { flag: 'wx', mode: 0o644 });
  try {
    chmodSync(temp, 0o644);
    renameSync(temp, join(agent, 'live.json'));
  } finally {
    rmSync(temp, { force: true });
  }
}
export function liveSettings(db: Database, dataDir: string) {
  const sql = db.$client;
  const find = sql.query<{ settings: string }, [string]>(
    'SELECT settings FROM live_settings WHERE agent_id=?',
  );
  function get(id: AgentId) {
    const record = find.get(id);
    return record ? LiveSettings.parse(JSON.parse(record.settings)) : defaults;
  }
  const save = sql.transaction((id: AgentId, value: LiveSettings) => {
    sql.run('INSERT OR REPLACE INTO live_settings(agent_id,settings) VALUES(?,?)', [
      id,
      JSON.stringify(value),
    ]);
    publish(dataDir, id, value);
  });
  return { get, save, restore: (id: AgentId) => publish(dataDir, id, get(id)) };
}
