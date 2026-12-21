import type { Database } from '@taube-bot/platform/db';

interface Hit {
  id: number;
  agent: string;
  name: string;
  archived: number;
  at: string;
  excerpt: string;
}

const PAGE_SIZE = 25;
const fields = `s.rowid AS id, s.agent, coalesce(a.name,s.agent) AS name,
 (a.id IS NULL) AS archived, s.at`;
const source = 'FROM message_search s LEFT JOIN agents a ON a.id=s.agent';

/** Quote each term as literal FTS text. Operators in user input have no special meaning. */
export function search(db: Database, query: string, offset: number) {
  const terms = query
    .trim()
    .split(/\s+/u)
    .map((term) => '"' + term.replaceAll('"', '""') + '"');
  const sql = `SELECT ${fields},substr(snippet(message_search,0,'','',' … ',24),1,480) AS excerpt
 ${source} WHERE message_search MATCH ? ORDER BY rank,s.at DESC,s.rowid DESC LIMIT ? OFFSET ?`;
  return db.$client
    .query<Hit, [string, number, number]>(sql)
    .all(terms.join(' AND '), PAGE_SIZE, offset);
}

interface Message {
  id: number;
  role: string;
  body: string;
  at: string;
}
interface Target extends Hit {
  session: number | null;
  anchor: number | null;
}

/** A read-only window in the original conversation, including after agent deletion. */
export function context(db: Database, id: number) {
  const target = db.$client
    .query<Target, [number]>(
      `SELECT ${fields},s.body AS excerpt,s.session,s.anchor
 ${source} WHERE s.rowid=?`,
    )
    .get(id);
  if (!target) return null;
  const args = [target.agent, target.session, target.anchor ?? Number.MAX_SAFE_INTEGER] as [
    string,
    number | null,
    number,
  ];
  const messages = `SELECT id,role,text || coalesce(char(10) || (SELECT group_concat(json_extract(value,'$.title'),char(10)) FROM json_each(tools)), '') AS body,created_at AS at FROM chat_messages
 WHERE agent_id=? AND chat_session_id=? AND role IN ('user','agent') AND id`;
  const before = db.$client
    .query<Message, typeof args>(messages + ' <= ? ORDER BY id DESC LIMIT 6')
    .all(...args);
  const after = db.$client
    .query<Message, typeof args>(messages + ' > ? ORDER BY id LIMIT 5')
    .all(...args);
  return { target, messages: [...before.reverse(), ...after] };
}
