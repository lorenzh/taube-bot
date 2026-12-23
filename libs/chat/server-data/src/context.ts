import { searchTerms } from './search-terms';
import type { Database } from '@taube-bot/platform/db';
import type { AgentId } from '@taube-bot/shared/contracts';
import {
  ContextPolicy,
  ContextSettings,
  Inspection,
  SummaryText,
  type SessionSummary,
  type MemoryTool,
} from '@taube-bot/chat/contracts';

export interface Job {
  session: number;
  agent: AgentId;
  watermark: number;
  revision: string;
}
export interface Line {
  id: number;
  role: string;
  text: string;
}
interface Row extends Omit<SessionSummary, 'text'> {
  body: string | null;
  watermark: number;
}
const columns =
  'c.session AS sessionId,c.version,c.watermark,c.status,c.updated AS updatedAt,c.model,c.effort,c.body';
const latest =
  'c.version=(SELECT max(v.version) FROM conversation_summaries v WHERE v.session=c.session)';
const eligible = "m.kind='message' AND m.role='agent' AND m.status='complete'";
function decode({ body, ...row }: Row) {
  return { ...row, text: body ? SummaryText.parse(JSON.parse(body)) : null };
}
function archive(sql: Database['$client']) {
  return {
    latest(session: number) {
      const row = sql
        .query<Row, [number]>(
          `SELECT ${columns} FROM conversation_summaries c WHERE session=? ORDER BY version DESC LIMIT 1`,
        )
        .get(session);
      return row && decode(row);
    },
    list(agent: string, session: number, offset: number, query: string) {
      const terms = searchTerms(query).query;
      if (!terms && query.trim()) return [];
      return sql
        .query<Row, [string, number, string, number]>(
          `SELECT ${columns} FROM conversation_summaries c JOIN chat_sessions s ON s.id=c.session WHERE s.agent_id=? AND ${session ? 'c.session=?' : '?=0 AND ' + latest} AND ${terms ? 'c.id IN (SELECT rowid FROM summary_search WHERE summary_search MATCH ?)' : "?=''"} ORDER BY c.id DESC LIMIT 21 OFFSET ?`,
        )
        .all(agent, session, terms, offset)
        .map(decode);
    },
    search(agent: string, q: Extract<MemoryTool, { action: 'search' }>, offset: number) {
      const terms = searchTerms(q.query).query;
      if (!terms && q.query.trim()) return [];
      return sql
        .query<Row, [string, string, string, string, number]>(
          `SELECT ${columns} FROM conversation_summaries c JOIN chat_sessions s ON s.id=c.session WHERE s.agent_id=? AND s.without_memory=0 AND c.watermark=(SELECT max(m.id) FROM chat_messages m WHERE m.chat_session_id=c.session AND ${eligible}) AND c.status='ready' AND ${latest} AND c.updated BETWEEN ? AND ? AND ${terms ? 'c.id IN (SELECT rowid FROM summary_search WHERE summary_search MATCH ?)' : "?=''"} ORDER BY c.id DESC LIMIT 21 OFFSET ?`,
        )
        .all(agent, q.since ?? '', q.until ?? 'Z', terms, offset)
        .map(decode);
    },
  };
}
function writing(sql: Database['$client']) {
  return {
    save(value: SessionSummary, watermark: number) {
      sql.run(
        'INSERT INTO conversation_summaries(session,version,watermark,status,updated,model,effort,body) VALUES(?,?,?,?,?,?,?,?)',
        [
          value.sessionId,
          value.version,
          watermark,
          value.status,
          value.updatedAt,
          value.model,
          value.effort,
          value.text ? JSON.stringify(value.text) : null,
        ],
      );
      sql.run('DELETE FROM summary_jobs WHERE session=?', [value.sessionId]);
    },
  };
}
function sources(sql: Database['$client']) {
  return {
    sectionId(session: number, request: string) {
      return sql
        .query<{ id: number }, [number, string]>(
          `SELECT m.id FROM chat_messages m JOIN chat_sections s ON s.message_id=m.id WHERE m.chat_session_id=? AND m.id<=(SELECT id FROM chat_messages WHERE request_id=? AND role='user') ORDER BY m.id DESC LIMIT 1`,
        )
        .get(session, request)?.id;
    },
    requestSession(agent: string, request: string) {
      return sql
        .query<{ id: number }, [string, string]>(
          "SELECT chat_session_id AS id FROM chat_messages WHERE agent_id=? AND request_id=? AND role='user'",
        )
        .get(agent, request)?.id;
    },
    session(agent: string, id: number) {
      return sql
        .query<{ private: number; routine: string | null }, [string, number]>(
          'SELECT without_memory AS private,routine_request_id AS routine FROM chat_sessions WHERE agent_id=? AND id=?',
        )
        .get(agent, id);
    },
    message(session: number, request: string) {
      return sql
        .query<{ id: number }, [number, string]>(
          "SELECT id FROM chat_messages WHERE chat_session_id=? AND request_id=? AND role='user' AND kind='message'",
        )
        .get(session, request)?.id;
    },
  };
}
// SQLite counts Unicode code points in text, including supplementary characters.
const boundedText = `CASE WHEN length(m.text)>3000
 THEN substr(m.text,1,1499) || ' … ' || substr(m.text,-1498)
 ELSE substr(m.text,1,3000) END`;
function lines(sql: Database['$client']) {
  return {
    lines(session: number, watermark: number) {
      return sql
        .query<Line, [number, number]>(
          `SELECT m.id,m.role,${boundedText} AS text FROM chat_messages m WHERE m.chat_session_id=? AND m.id<=? AND m.kind='message' AND m.role IN ('agent','user') AND EXISTS(SELECT 1 FROM chat_messages a WHERE a.request_id=m.request_id AND a.role='agent' AND a.status='complete') ORDER BY m.id DESC LIMIT 32`,
        )
        .all(session, watermark)
        .reverse();
    },
    recent(agent: string, except: number) {
      return sql
        .query<{ id: number; watermark: number }, [string, number]>(
          `SELECT s.id,max(m.id) AS watermark FROM chat_sessions s JOIN chat_messages m ON s.id=m.chat_session_id WHERE s.agent_id=? AND s.id<>? AND s.routine_request_id IS NULL AND s.without_memory=0 AND ${eligible} GROUP BY s.id ORDER BY watermark DESC LIMIT 11`,
        )
        .all(agent, except);
    },
    watermark(session: number) {
      return sql
        .query<{ id: number | null }, [number]>(
          `SELECT max(m.id) AS id FROM chat_messages m WHERE m.chat_session_id=? AND ${eligible}`,
        )
        .get(session)?.id;
    },
  };
}
function jobs(sql: Database['$client']) {
  return {
    schedule(session: number, watermark: number, due: string) {
      sql.run('INSERT OR REPLACE INTO summary_jobs VALUES(?,?,?,?)', [
        session,
        watermark,
        due,
        crypto.randomUUID(),
      ]);
    },
    expedite(agent: string, except: number) {
      sql.run(
        "UPDATE summary_jobs SET due='' WHERE session IN (SELECT id FROM chat_sessions WHERE agent_id=? AND id<>?)",
        [agent, except],
      );
    },
    cancel(agent: string) {
      sql.run(
        'DELETE FROM summary_jobs WHERE session IN (SELECT id FROM chat_sessions WHERE agent_id=?)',
        [agent],
      );
    },
    pending(session: number) {
      return sql
        .query<{ revision: string }, [number]>('SELECT revision FROM summary_jobs WHERE session=?')
        .get(session)?.revision;
    },
    due(now: string) {
      return sql
        .query<Job, [string]>(
          'SELECT j.*,s.agent_id AS agent FROM summary_jobs j JOIN chat_sessions s ON s.id=j.session WHERE due<=? ORDER BY due,watermark DESC LIMIT 1',
        )
        .get(now);
    },
  };
}
export type Reference = { kind: 'summary' | 'memory'; source: number };
function snapshots(sql: Database['$client']) {
  return {
    inspect(agent: string, session: number, request: string) {
      const row = sql
        .query<{ details: string }, [string, number, number, string, string]>(
          `SELECT details FROM context_dispatch d JOIN chat_sessions s ON s.id=d.session WHERE s.agent_id=? AND (?=0 OR session=?) AND (?='' OR request=?) ORDER BY d.rowid DESC LIMIT 1`,
        )
        .get(agent, session, session, request, request);
      return row ? Inspection.parse(JSON.parse(row.details)) : undefined;
    },
    update(view: Inspection) {
      sql.run('UPDATE context_dispatch SET details=? WHERE request=?', [
        JSON.stringify(view),
        view.requestId,
      ]);
    },
    record(view: Inspection, refs: Reference[]) {
      sql.run('INSERT OR REPLACE INTO context_dispatch VALUES(?,?,?,?)', [
        view.requestId,
        view.sessionId,
        view.at,
        JSON.stringify(view),
      ]);
      for (const { kind, source } of refs)
        sql.run('INSERT OR IGNORE INTO context_source VALUES(?,?,?)', [
          view.requestId,
          kind,
          source,
        ]);
    },
    expire(before: string) {
      sql.run('DELETE FROM context_dispatch WHERE at<?', [before]);
    },
  };
}
function settingsReader(sql: Database['$client']) {
  return function read(scope: string) {
    const row = sql
      .query<{ config: string }, [string]>('SELECT config FROM context_settings WHERE scope=?')
      .get(scope);
    return row ? (JSON.parse(row.config) as unknown) : undefined;
  };
}
export function contextRepository(db: Database) {
  const sql = db.$client;
  const read = settingsReader(sql);
  return {
    ...writing(sql),
    ...lines(sql),
    ...archive(sql),
    ...sources(sql),
    ...jobs(sql),
    ...snapshots(sql),
    transaction: <T>(fn: () => T) => db.transaction(fn),
    settings: () =>
      ContextSettings.parse(
        read('@global') ?? {
          enabled: true,
          backend: 'local',
          model: 'extractive',
          effort: 'default',
          window: 3,
          budget: 1200,
          retentionDays: 30,
        },
      ),
    policy: (agent: string) =>
      ContextPolicy.parse(read(agent) ?? { summaries: true, injection: true, tools: true }),
    configure(scope: string, value: ContextSettings | ContextPolicy, cancel = true) {
      sql.run('INSERT OR REPLACE INTO context_settings VALUES(?,?)', [
        scope,
        JSON.stringify(value),
      ]);
      if (!cancel) return;
      if (scope === '@global') sql.run('DELETE FROM summary_jobs');
      else
        sql.run(
          'DELETE FROM summary_jobs WHERE session IN (SELECT id FROM chat_sessions WHERE agent_id=?)',
          [scope],
        );
    },
  };
}
export type ContextRepository = ReturnType<typeof contextRepository>;
