import type { SkillBundle, SkillItem } from '@taube-bot/agents/contracts/skills';
import type { SkillRevision, SkillStore } from '@taube-bot/agents/server-data';
import { systemSkills } from './system-skills';

export class SkillError extends Error {
  constructor(readonly code: 'missing' | 'invalid' | 'conflict' | 'limit') {
    super(code);
  }
}
export const GLOBAL = '@global';
const builtins = systemSkills.map((bundle) => ({
  bundle,
  name: bundle.name,
  scope: '@system',
  version: 1,
  updatedAt: '',
  enabled: true,
}));
export function required<T>(value: T | null | undefined): T {
  if (value == null) throw new SkillError('missing');
  return value;
}
function item(row: SkillRevision, scope: string, overrides = false): SkillItem {
  const { name, source, ref, description } = required(row.bundle);
  return {
    name,
    source,
    ref,
    description,
    scope: row.scope,
    version: row.version,
    enabled: row.enabled === true,
    updatedAt: row.updatedAt,
    inherited: row.scope === GLOBAL && scope !== GLOBAL,
    overrides,
  };
}
function effective(rows: SkillRevision[], scope: string) {
  const globals = rows.filter((r) => r.scope === GLOBAL && r.bundle);
  const byName = new Map<string, SkillRevision>(globals.map((r) => [r.name, r]));
  for (const row of rows.filter((r) => r.scope !== GLOBAL)) {
    const inherited = byName.get(row.name);
    if (row.bundle) byName.set(row.name, row);
    else if (inherited && row.enabled !== null)
      byName.set(row.name, { ...inherited, enabled: row.enabled });
  }
  for (const system of builtins) byName.set(system.name, system);
  return [...byName.values()].map((row) => ({
    item: item(
      row,
      scope,
      row.scope === scope && scope !== GLOBAL && globals.some((g) => g.name === row.name),
    ),
    bundle: required(row.bundle),
  }));
}
export function skillView(store: SkillStore, scope: string) {
  const rows = store.current(scope);
  const entries = effective(rows, scope);
  const find = (name: string) => entries.find((e) => e.item.name === name);
  const history = (name: string) => store.history(find(name)?.item.scope ?? scope, name);
  function get(name: string, version?: number): SkillBundle {
    const entry = find(name);
    if (version === undefined || entry?.item.version === version) return required(entry).bundle;
    return required(history(name).find((r) => r.version === version)?.bundle);
  }
  return {
    entries,
    defaultEnabled: (name: string) =>
      rows.find((r) => r.scope === GLOBAL && r.name === name)?.enabled,
    find,
    get,
    history: (name: string) => history(name).map((row) => item(row, scope)),
    stamp: (name: string) =>
      rows
        .filter((r) => r.name === name)
        .map((r) => r.version)
        .sort()
        .join(','),
  };
}
