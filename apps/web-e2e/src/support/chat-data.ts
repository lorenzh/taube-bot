import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import type { Page } from '@playwright/test';

// The same place the server starts with (`start` target of apps/server, and the CI command).
const ROOT = join(import.meta.dirname, '../../../..');
const DATA_DIR = process.env['TAUBE_BOT_DATA'] ?? join(ROOT, 'tmp/e2e-data');
const DATABASE = join(DATA_DIR, 'db', 'taube-bot.sqlite');

export interface CreatedAgent {
  readonly id: string;
  readonly name: string;
}

let nextAgent = 0;

/**
 * Creates an agent through the API, from the page so that cookies and origin are the app's own.
 * The name is unique within the run: the server keeps its data between the tests.
 */
export async function createAgent(page: Page, label: string): Promise<CreatedAgent> {
  nextAgent += 1;
  const name = `${label} ${Date.now().toString(36)}${nextAgent}`;
  const agent = await page.evaluate(
    async (body) => {
      const response = await fetch('/api/agents', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`creating the agent failed: ${response.status}`);
      return (await response.json()) as CreatedAgent;
    },
    { name, backend: 'claude' },
  );
  return { id: agent.id, name };
}

export interface SeedMessage {
  readonly kind?: 'message' | 'routine';
  readonly role: 'user' | 'agent';
  readonly text: string;
  readonly createdAt: string;
  readonly status?: 'complete' | 'failed';
  readonly errorCode?: string;
  readonly sessionId?: string;
  /** Pairs a prompt with its answer; defaults to a fresh one. The agent's ID is put before it. */
  readonly requestId?: string;
}

export interface SeedSession {
  readonly startedAt: string;
  /** A closed session ends the chat's run; an open one is what the next message continues. */
  readonly closed: boolean;
  readonly messages: readonly SeedMessage[];
}

// Runs under Bun, which has `bun:sqlite`; Playwright's own process is Node. The inserts mirror
// `chat_sessions` and `chat_messages` of libs/chat/server-data and are the only way to get a
// long history without running a turn, which needs a real Taube.
const SEED_SCRIPT = `
import { Database } from 'bun:sqlite';
const { file, agentId, sessions } = JSON.parse(process.env.SEED);
const db = new Database(file);
db.run('PRAGMA busy_timeout = 5000');
const session = db.prepare('INSERT INTO chat_sessions (agent_id, backend, started_at, closed_at) VALUES (?, ?, ?, ?)');
const message = db.prepare(
  'INSERT INTO chat_messages (agent_id, chat_session_id, role, kind, request_id, text, status, error_code, tools, omitted_tools, created_at, taube_session_id) ' +
  "VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', 0, ?, ?)");
let n = 0;
db.transaction(() => {
  for (const s of sessions) {
    const id = session.run(agentId, 'claude', s.startedAt, s.closed ? s.messages.at(-1).createdAt : null).lastInsertRowid;
    for (const m of s.messages) {
      n += 1;
      message.run(agentId, id, m.role, m.kind ?? 'message', agentId + '-' + (m.requestId ?? 'seed-' + n), m.text, m.status ?? 'complete', m.errorCode ?? null, m.createdAt, m.sessionId ?? null);
    }
  }
})();
`;

/** Puts finished chat sessions of an agent into the server's database, oldest session first. */
export function seedChat(agentId: string, sessions: readonly SeedSession[]): void {
  execFileSync('bun', ['-e', SEED_SCRIPT], {
    env: { ...process.env, SEED: JSON.stringify({ file: DATABASE, agentId, sessions }) },
    stdio: 'pipe',
  });
}

/** `count` alternating prompts and answers, one minute apart from `start`, with synthetic text. */
export function conversation(count: number, start: Date, prefix = 'Message'): SeedMessage[] {
  return Array.from({ length: count }, (_, index) => ({
    role: index % 2 === 0 ? ('user' as const) : ('agent' as const),
    text: `${prefix} ${index + 1}`,
    createdAt: new Date(start.getTime() + index * 60_000).toISOString(),
    requestId: `${prefix.toLowerCase().replaceAll(' ', '-')}-${Math.floor(index / 2)}`,
  }));
}

/** Emulate the waiting changes a container submits through the private agent API. */
export function seedProposals(name: string): number[] {
  const script = `
 import {Database} from 'bun:sqlite';
 const db=new Database(process.env.FILE);
 db.run('PRAGMA busy_timeout = 5000');
 const insert=db.prepare('INSERT INTO proposals ("change",created_at) VALUES (?,?)');
 const ids=['instruction','setup'].map(field=>{
 const proposed=field==='instruction'?{action:'agents-create',fields:{name:process.env.NAME,backend:'codex',workingMode:'orchestrator',setupScript:'',instruction:''}}:{action:'global-setup',text:'echo proposal-test '+process.env.NAME};
 return insert.run(JSON.stringify(proposed),new Date().toISOString()).lastInsertRowid;
 });
 console.log(JSON.stringify(ids));
 `;
  return JSON.parse(
    execFileSync('bun', ['-e', script], {
      env: { ...process.env, FILE: DATABASE, NAME: name },
      encoding: 'utf8',
    }),
  ) as number[];
}

export async function selectLatest(page: Page) {
  await page.getByTestId('session-history').click();
  await page.getByTestId('session-row').first().click();
}
