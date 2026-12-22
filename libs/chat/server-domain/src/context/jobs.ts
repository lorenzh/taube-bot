import type { ContextRepository, Job } from '@taube-bot/chat/server-data';
import type { ContextSettings, SummaryText } from '@taube-bot/chat/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { summarize, sensitive } from './provider';

export function available(repo: ContextRepository, agent: string, id: number) {
  const session = repo.session(agent, id);
  return !!session && !session.private && !session.routine;
}
function persist(
  repo: ContextRepository,
  job: Job,
  options: { settings: ContextSettings; at: string; text: SummaryText | null },
) {
  const { settings, at, text } = options;
  if (repo.pending(job.session) !== job.revision) return;
  const version = (repo.latest(job.session)?.version ?? 0) + 1;
  const { model, effort } = settings;
  repo.save(
    {
      sessionId: job.session,
      version,
      model,
      effort,
      status: text ? 'ready' : 'failed',
      updatedAt: at,
      text,
    },
    job.watermark,
  );
}
function expiry(repo: ContextRepository, now: Date) {
  const days = repo.settings().retentionDays;
  repo.expire(days ? new Date(now.getTime() - 86400000 * days).toISOString() : 'Z');
}
export function createWorker(repo: ContextRepository, now: () => Date) {
  let running = false;
  let nextExpiry = 0;
  const sample = async (settings: ContextSettings, lines: Parameters<typeof summarize>[1]) => {
    if (running) throw Error('Busy');
    running = true;
    try {
      return await summarize(settings, lines);
    } finally {
      running = false;
    }
  };
  async function process() {
    if (running) return;
    if (now().getTime() >= nextExpiry) {
      expiry(repo, now());
      nextExpiry = now().getTime() + 3600000;
    }
    const job = repo.due(now().toISOString());
    if (!job) return;
    running = true;
    try {
      const settings = repo.settings();
      const lines = repo.lines(job.session, job.watermark);
      const valid = () => repo.pending(job.session) === job.revision;
      const text = await summarize(settings, lines, valid).catch(() => null);
      const safe = text && !sensitive(JSON.stringify(text)) ? text : null;
      repo.transaction(() => persist(repo, job, { settings, at: now().toISOString(), text: safe }));
    } finally {
      running = false;
    }
  }
  return {
    sample,
    schedule: scheduler(repo, now),
    process,
    expire: () => expiry(repo, now()),
    expedite: (agent: string) => repo.expedite(agent, 0),
  };
}
export async function awaitHandover(
  repo: ContextRepository,
  agent: string,
  id: number,
  worker: { process: () => Promise<void>; stopped: () => boolean },
) {
  repo.expedite(agent, id);
  const settings = repo.settings();
  if (!settings.enabled || !repo.policy(agent).injection || !available(repo, agent, id)) return;
  const sessions = repo.recent(agent, id).slice(0, settings.window);
  const deadline = performance.now() + 1950;
  while (sessions.some((s) => repo.pending(s.id)) && performance.now() < deadline) {
    if (worker.stopped()) return;
    void worker.process().catch(() => undefined);
    await Bun.sleep(25);
  }
}

function scheduler(repo: ContextRepository, now: () => Date) {
  return function schedule(agent: AgentId, id: number, minutes: number) {
    if (!available(repo, agent, id) || !repo.settings().enabled || !repo.policy(agent).summaries)
      return false;
    const watermark = repo.watermark(id);
    if (!watermark) return false;
    repo.schedule(id, watermark, new Date(now().getTime() + minutes * 60000).toISOString());
    return true;
  };
}
