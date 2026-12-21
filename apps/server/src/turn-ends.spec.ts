import { describe, expect, it } from 'bun:test';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { openQueue } from '@taube-bot/queue/server-domain';
import { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';
import { observeTurnEnds } from './turn-ends';

const MIGRATIONS = join(import.meta.dir, '../../../migrations');
const RESEARCH = AgentId.parse('research');
const SESSION = TaubeSessionId.parse('session-1');

function setup() {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: MIGRATIONS });
  const clock = createManualClock(new Date('2026-12-21T09:00:00.000Z'));
  const lines: string[] = [];
  const logger = createLogger({ level: 'info', clock, write: (line) => lines.push(line) });
  const turns = observeTurnEnds(openQueue({ db, clock }), logger);
  const ended: unknown[] = [];
  turns.onEnded((turn) => void ended.push(turn));
  /** A claimed entry with its run recorded, as the chat leaves it while a turn runs. */
  const claim = () => {
    const entry = turns.queue.enqueue({ agentId: RESEARCH, kind: 'message', content: 'Hi' });
    if (!entry.ok) throw new Error(entry.code);
    turns.queue.claimNext(RESEARCH, { containerRunning: true });
    turns.queue.attachSession(entry.value.requestId, SESSION);
    return entry.value.requestId;
  };
  return { turns, ended, lines, claim };
}

describe('observeTurnEnds', () => {
  it('§6: tells when the chat closes a turn as done, with its session', () => {
    const { turns, ended, claim } = setup();
    const requestId = claim();

    const closed = turns.queue.markDone(requestId);

    expect(closed.ok).toBe(true);
    expect(ended).toEqual([{ agentId: RESEARCH, requestId, taubeSessionId: SESSION }]);
  });

  it('§6: tells when a turn failed as well', () => {
    const { turns, ended, claim } = setup();
    const requestId = claim();

    turns.queue.markFailed(requestId);

    expect(ended).toEqual([{ agentId: RESEARCH, requestId, taubeSessionId: SESSION }]);
  });

  it('§6: a second end of the same turn is refused by the queue and told once', () => {
    const { turns, ended, claim } = setup();
    const requestId = claim();

    turns.queue.markDone(requestId);
    const again = turns.queue.markFailed(requestId);

    expect(again.ok).toBe(false);
    expect(ended).toHaveLength(1);
  });

  it('§6: an entry that is no running turn ends nothing', () => {
    const { turns, ended } = setup();
    const entry = turns.queue.enqueue({ agentId: RESEARCH, kind: 'message', content: 'Hi' });
    if (!entry.ok) throw new Error(entry.code);

    expect(turns.queue.markDone(entry.value.requestId).ok).toBe(false);
    expect(ended).toEqual([]);
  });

  it('§6: a failing listener is logged by its type and the turn still ends', () => {
    const { turns, lines, claim } = setup();
    turns.onEnded(() => {
      throw new TypeError('secret-text');
    });
    const requestId = claim();

    const closed = turns.queue.markDone(requestId);

    expect(closed.ok).toBe(true);
    expect(lines.join('\n')).toContain('turn end listener failed');
    expect(lines.join('\n')).toContain('TypeError');
    expect(lines.join('\n')).not.toContain('secret-text');
  });
});
it('§7: discarding a queued routine releases its running marker', () => {
  const { turns, ended } = setup();
  const entry = turns.queue.enqueue({ agentId: RESEARCH, kind: 'routine', content: 'Daily' });
  if (!entry.ok) throw new Error(entry.code);
  turns.queue.discard(entry.value.requestId);
  expect(ended).toHaveLength(1);
});
