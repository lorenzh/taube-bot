import type { Database } from '@taube-bot/platform/db';
import { SkillBundle, type SkillProposal } from '@taube-bot/agents/contracts/skills';

interface Row {
  scope: string;
  name: string;
  version: number;
  updatedAt: string;
  enabled: number | null;
  bundle: string | null;
}
type Request = SkillProposal & { stamp: string };
function parse(row: Row) {
  return {
    ...row,
    enabled: row.enabled === null ? null : Boolean(row.enabled),
    bundle: row.bundle === null ? null : SkillBundle.parse(JSON.parse(row.bundle)),
  };
}
export type SkillRevision = ReturnType<typeof parse>;
export function skillStore({ $client: sql }: Database) {
  const current = sql.query<Row, [string]>(
    "SELECT * FROM skill_versions WHERE version IN (SELECT max(version) FROM skill_versions WHERE scope IN ('@global',?) GROUP BY scope,name)",
  );
  const previous = sql.query<Row, [string, string]>(
    'SELECT * FROM skill_versions WHERE scope=? AND name=? AND bundle IS NOT NULL ORDER BY version DESC LIMIT 100',
  );
  return {
    ids: () =>
      sql
        .query<{ id: string }, []>('SELECT id FROM agents')
        .all()
        .map((row) => row.id),
    current: (scope: string) => current.all(scope).map(parse),
    history: (scope: string, name: string) => previous.all(scope, name).map(parse),
    save: ({ scope, name, updatedAt, enabled, bundle }: Omit<SkillRevision, 'version'>) => {
      sql.run('INSERT INTO skill_versions(scope,name,updatedAt,enabled,bundle) VALUES(?,?,?,?,?)', [
        scope,
        name,
        updatedAt,
        enabled === null ? null : Number(enabled),
        bundle ? JSON.stringify(bundle) : null,
      ]);
    },
    ...requests(sql),
  };
}
function requests(sql: Database['$client']) {
  const find = sql.query<Request, [number]>('SELECT * FROM skill_requests WHERE id=?');
  return {
    pending: () =>
      sql.query<Request, []>("SELECT * FROM skill_requests WHERE status='pending'").all(),
    get: (id: number) => find.get(id),
    submit: ({
      agentId,
      scope,
      name,
      action,
      source,
      ref,
      createdAt,
      stamp,
    }: Omit<Request, 'id' | 'status'>) => {
      const result = sql.run(
        'INSERT INTO skill_requests(agentId,scope,name,action,source,ref,createdAt,stamp) VALUES(?,?,?,?,?,?,?,?)',
        [agentId, scope, name, action, source, ref, createdAt, stamp],
      );
      return find.get(Number(result.lastInsertRowid));
    },
    close: (id: number, status: 'approved' | 'rejected') => {
      if (
        sql.run("UPDATE skill_requests SET status=? WHERE id=? AND status='pending'", [status, id])
          .changes !== 1
      )
        throw Error('Closed request');
    },
  };
}
export type SkillStore = ReturnType<typeof skillStore>;
