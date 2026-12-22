import { createViews } from './views';
import type { SessionRecord } from '@losoft/taube/contract';
import type { Timer } from '@taube-bot/platform/server-kit';
import { dispatcherOf } from '@taube-bot/platform/taube';
import type { RecordRow } from '@taube-bot/subagents/server-data';
import type { Context } from './ports';
import { scoped, describePrompt, family, fromRecord, running } from './record';

const TWO_HOURS = 7200000;
const WAIT_MS = 15000;
function finalRow(
  ctx: Context,
  row: RecordRow,
  reason: RecordRow['reason'],
  result: string | null,
): RecordRow {
  const status = reason === null ? row.status : 'interrupted';
  const endedAt = row.endedAt ?? ctx.clock.now().toISOString();
  const lastEvent = [status, reason, result?.split(/\r?\n/, 1)[0]]
    .filter(Boolean)
    .join(': ')
    .slice(0, 120);
  return { ...row, status, endedAt, reason, result, lastEvent };
}
async function resultOf(ctx: Context, row: RecordRow) {
  const timeout = new AbortController();
  const timer = ctx.clock.setTimer(() => timeout.abort(), WAIT_MS);
  try {
    const signal = AbortSignal.any([ctx.signal, timeout.signal]);
    const answer = await ctx.taube.waitForSession({ ...scoped(row), signal });
    if (!answer.ok) return null;
    return answer.value.find((item) => item.id === row.id)?.result?.text.slice(0, 2000) ?? null;
  } finally {
    timer.cancel();
  }
}
function currentMain(main: SessionRecord[], r: SessionRecord) {
  const at = Date.parse(r.startedAt);
  return (
    main.find(
      (m) =>
        Date.parse(m.startedAt) <= at && (m.finishedAt === null || Date.parse(m.finishedAt) >= at),
    )?.id ?? null
  );
}
function eligible(row: RecordRow) {
  return (
    !row.grandchild &&
    (row.status !== 'interrupted' || row.reason === 'timeout' || row.reason === 'user')
  );
}

export class Lifecycle {
  private readonly main = new Map<string, SessionRecord>();
  private readonly timers = new Map<string, Timer>();
  private readonly stopping = new Set<string>();
  readonly views: ReturnType<typeof createViews>;
  constructor(private readonly ctx: Context) {
    this.views = createViews(ctx);
  }
  private finish(row: RecordRow, reason: RecordRow['reason'], result: string | null) {
    const { records, activity, feedback, signal } = this.ctx;
    if (signal.aborted || records.get(row.agentId, row.id)?.endedAt != null) return;
    this.views.stop(row.id);
    this.timers.get(row.id)?.cancel();
    this.timers.delete(row.id);
    const end = finalRow(this.ctx, row, reason, result);
    records.save(end);
    activity(row.agentId, row.id, false);
    if (eligible(end)) feedback(end);
  }
  async stop(row: RecordRow, reason: 'user' | 'timeout') {
    if (this.stopping.has(row.id) || row.endedAt !== null) return false;
    this.stopping.add(row.id);
    try {
      const stopped = await this.ctx.taube.stopSession(scoped(row));
      const result = stopped.ok ? await resultOf(this.ctx, row) : null;
      this.finish(row, stopped.ok ? reason : 'stop-failed', result);
      return stopped.ok;
    } finally {
      this.stopping.delete(row.id);
    }
  }
  private track(row: RecordRow) {
    if (this.timers.has(row.id)) return;
    const { clock, activity, timeoutMs = TWO_HOURS } = this.ctx;
    const remaining = Date.parse(row.startedAt) + timeoutMs - clock.now().getTime();
    this.timers.set(
      row.id,
      clock.setTimer(
        () => void this.stop(this.ctx.records.get(row.agentId, row.id) ?? row, 'timeout'),
        Math.max(0, Math.min(remaining, timeoutMs)),
      ),
    );
    activity(row.agentId, row.id, true);
  }
  private async observe(row: RecordRow, old: RecordRow | undefined) {
    const { records, signal, taube } = this.ctx;
    if (running(row.status)) {
      records.save(row);
      this.track(row);
    }
    await readPrompt(row, taube);
    if (
      signal.aborted ||
      this.stopping.has(row.id) ||
      records.get(row.agentId, row.id)?.endedAt != null
    )
      return;
    if (running(row.status)) {
      records.save(row);
      return;
    }
    const result = await resultOf(this.ctx, row);
    if (signal.aborted || this.stopping.has(row.id)) return;
    if (old === undefined) records.save(finalRow(this.ctx, row, null, result));
    else this.finish(row, null, result);
  }
  async snapshot(batch: SessionRecord[]) {
    const { agent, records, signal } = this.ctx;
    if (signal.aborted) return;
    const ids = new Set(batch.map((r) => r.id));
    for (const row of records.active(agent)) {
      if (row.endedAt === null && !ids.has(row.id)) this.finish(row, 'container', null);
    }
    await this.apply(batch);
  }
  async apply(batch: SessionRecord[]) {
    const { agent, records, chain, signal } = this.ctx;
    for (const r of batch) if (r.dispatcher === dispatcherOf(agent)) this.main.set(r.id, r);
    const parents = family(agent, [...this.main.values(), ...batch], records.active(agent));
    for (const r of batch) {
      if (signal.aborted) return;
      if (parents.main.has(r.id) || !r.id || !Number.isFinite(Date.parse(r.startedAt))) continue;
      const current = currentMain([...this.main.values()], r);
      const row = fromRecord(agent, r, { ...parents, current }, null);
      row.chatSessionId = chain(agent, row.parentId);
      const old = records.get(agent, row.id);
      if (finished(records, row, old)) continue;
      preserve(row, old);
      await this.observe(row, old);
    }
  }
  close(interrupt: boolean) {
    this.views.close();
    for (const timer of this.timers.values()) timer.cancel();
    const { records, agent } = this.ctx;
    if (interrupt)
      for (const row of records.active(agent))
        if (row.endedAt === null) records.save(finalRow(this.ctx, row, 'container', null));
  }
}

function preserve(row: RecordRow, old?: RecordRow) {
  if (old)
    Object.assign(row, {
      chatSessionId: old.chatSessionId,
      parentId: old.parentId ?? row.parentId,
      grandchild: old.grandchild || row.grandchild,
      title: old.title,
      prompt: old.prompt,
      lastEvent: old.lastEvent,
    });
}
async function readPrompt(row: RecordRow, taube: Context['taube']) {
  if (row.prompt === null) {
    const turns = await taube.readTurns(scoped(row));
    const prompt = turns.ok ? turns.value.turns[0]?.prompt : undefined;
    if (prompt !== undefined) Object.assign(row, describePrompt(prompt, row.requestId));
  }
}

function finished(records: Context['records'], row: RecordRow, old?: RecordRow) {
  return old?.endedAt != null || records.deleted(row.agentId, row.id);
}
