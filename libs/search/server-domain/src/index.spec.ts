import { expect, it } from 'bun:test';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';
import { search, context } from './index';

function fixture() {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: join(import.meta.dir, '../../../../migrations') });
  db.$client.run(
    "INSERT INTO chat_sessions(agent_id,backend,started_at) VALUES('research','claude','2026-03-01T10:00:00Z')",
  );
  db.$client
    .run(`INSERT INTO chat_messages(agent_id,chat_session_id,role,request_id,text,status,tools,omitted_tools,created_at)
 VALUES('research',1,'agent','req','Überblick Freitag','complete','[{"title":"Buildbericht","output":"excluded"}]',0,'2026-03-01T10:00:00Z')`);
  return db;
}

it('§11.2: archived chat text and tool titles are searchable but tool output is not', () => {
  const db = fixture();
  expect(search(db, 'überblick Freitag', 0)[0]).toMatchObject({ agent: 'research', archived: 1 });
  expect(search(db, 'Buildbericht', 0)).toHaveLength(1);
  expect(search(db, 'excluded', 0)).toEqual([]);
  expect(search(db, '" OR *', 0)).toEqual([]);
  expect(context(db, 1)?.messages[0]?.body).toContain('Freitag');
  db.$client.run("UPDATE chat_messages SET text='Samstag'");
  expect(search(db, 'Freitag', 0)).toEqual([]);
  expect(search(db, 'Samstag', 0)).toHaveLength(1);
  db.$client.run('DELETE FROM chat_sessions');
  expect(search(db, 'Samstag', 0)).toEqual([]);
});

it('§11.2: only result excerpts are indexed and linked to the parent chat', () => {
  const db = fixture();
  db.$client
    .run(`INSERT INTO subagents(agent_id,taube_session_id,grandchild,chat_session_id,target,title,prompt,last_event,status,started_at,result)
 VALUES('research','child',0,1,'test','Task','excluded','excluded','completed','2026-03-01T10:00:01Z','Ergebnis')`);
  const hits = search(db, 'Ergebnis', 0);
  expect(hits[0]?.id).toBeLessThan(0);
  expect(context(db, -1)?.messages[0]?.body).toContain('Freitag');
  expect(search(db, 'excluded', 0)).toEqual([]);
  db.$client.run('UPDATE subagents SET result=null');
  expect(search(db, 'Ergebnis', 0)).toEqual([]);
});

it('§11.2: treats out-of-order terms as a conjunction', () => {
  const db = fixture();
  expect(search(db, 'Freitag Überblick', 0)).toHaveLength(1);
});

it('§11.2: keeps matched tool titles in the conversation without tool output', () => {
  const db = fixture();
  const message = context(db, 1)?.messages[0];
  expect(message?.body).toContain('Buildbericht');
  expect(message?.body).not.toContain('excluded');
});

it('§11.2: pages tied ranks without dropping or repeating hits', () => {
  const db = fixture();
  for (let i = 0; i < 27; i++) {
    db.$client.run(
      `INSERT INTO chat_messages(agent_id,chat_session_id,role,request_id,text,status,tools,omitted_tools,created_at)
 VALUES('research',1,'user',?,'Wednesday','complete','[]',0,'2026-03-01T10:00:00Z')`,
      ['item-' + i],
    );
  }
  const first = search(db, 'Wednesday', 0);
  const last = search(db, 'Wednesday', 25);
  expect(first).toHaveLength(25);
  expect(new Set([...first, ...last].map((hit) => hit.id)).size).toBe(27);
});
