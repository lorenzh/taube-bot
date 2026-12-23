import { outcomes } from './outcomes';
import type {
  ContextCommand,
  ContextResult,
  Inspection,
  SessionSummary,
  MemoryTool,
} from '@taube-bot/chat/contracts';
import { contextRepository } from '@taube-bot/chat/server-data';
import type { Database } from '@taube-bot/platform/db';
import type { AgentId } from '@taube-bot/shared/contracts';
import { openMemoryStore } from '../memory';
import { compose, toolsEnabled, type Environment, type Inputs } from './selection';
import { createWorker, available, awaitHandover } from './jobs';
import { checkSources, models, validate, sensitive } from './provider';
import { tool, type Running } from './tools';

interface Options extends Pick<Environment, 'now' | 'instructions'> {
  db: Database;
  running?: (agent: AgentId) => Running | undefined;
}
type Worker = ReturnType<typeof createWorker>;
const example = [
  { id: 1, role: 'user', text: 'Plan a train journey after 9 AM.' },
  { id: 2, role: 'agent', text: 'The 10 AM train is available. Booking pending.' },
];
function invalid(): never {
  throw Error('Invalid context request');
}
async function configure(
  env: Environment,
  worker: Worker,
  q: ContextCommand,
): Promise<ContextResult> {
  const settings = q.settings;
  if (q.action === 'settings') return { settings: env.repo.settings(), models: await models() };
  if (!settings) return invalid();
  if (q.action === 'test') {
    const start = Date.now();
    await validate(settings);
    const sample = await worker.sample(settings, example);
    return { sample, durationMs: Date.now() - start };
  }
  if (settings.enabled) await validate(settings);
  const old = env.repo.settings();
  env.repo.configure(
    '@global',
    settings,
    !settings.enabled ||
      old.model !== settings.model ||
      old.backend !== settings.backend ||
      old.effort !== settings.effort,
  );
  worker.expire();
  return { settings };
}
function pending(env: Environment, id: number, version: number): SessionSummary {
  const { model, effort } = env.repo.settings();
  return {
    model,
    effort,
    sessionId: id,
    version,
    status: 'pending',
    updatedAt: env.now().toISOString(),
    text: null,
  };
}
function canSummarize({ repo }: Environment, agent: string, id: number) {
  return (
    available(repo, agent, id) &&
    !!repo.watermark(id) &&
    repo.settings().enabled &&
    repo.policy(agent).summaries
  );
}
function inspection(env: Environment, agent: AgentId, q: ContextCommand): ContextResult {
  const { repo } = env;
  const session = q.sessionId ?? repo.requestSession(agent, q.requestId ?? '');
  if (!session || !repo.session(agent, session)) return invalid();
  const inspection = repo.inspect(agent, session, q.requestId ?? '');
  const summaries: SessionSummary[] = [];
  const current = repo.latest(session);
  if (repo.pending(session)) summaries.push(pending(env, session, nextVersion(current)));
  if (current) summaries.push(current);
  return {
    inspection,
    summaries,
    sessionId: session,
    canSummarize: canSummarize(env, agent, session),
  };
}
function nextVersion(current: SessionSummary | null) {
  return (current?.version ?? 0) + 1;
}
function change(env: Environment, worker: Worker, q: ContextCommand): ContextResult {
  const { repo } = env;
  const { agentId: agent, sessionId: id } = q;
  if (!agent || !id || !available(repo, agent, id)) return invalid();
  const current = repo.latest(id);
  if (q.version !== undefined && current?.version !== q.version) return invalid();
  if (q.action === 'retry') {
    if (!worker.schedule(agent, id, 0)) return invalid();
    return { summaries: [pending(env, id, nextVersion(current))] };
  }
  return edit(env, q, id, current);
}
function edit(
  env: Environment,
  q: ContextCommand,
  id: number,
  current: ReturnType<Environment['repo']['latest']>,
) {
  const { summary } = q;
  const { repo } = env;
  if (!summary || !current || !q.version || sensitive(JSON.stringify(summary))) return invalid();
  const text = checkSources(summary, repo.lines(id, current.watermark));
  const result: SessionSummary = {
    ...current,
    status: 'ready',
    updatedAt: env.now().toISOString(),
    model: 'manual',
    effort: 'default',
    text,
    version: q.version + 1,
  };
  if (repo.watermark(id) !== current.watermark) return invalid();
  repo.save(result, current.watermark);
  return { summaries: [result] };
}
function commands(env: Environment, worker: Worker) {
  return async (q: ContextCommand): Promise<ContextResult> => {
    if (['settings', 'test', 'saveSettings'].includes(q.action)) return configure(env, worker, q);
    const agent = q.agentId;
    if (!agent || !env.instructions(agent)) return invalid();
    return scoped(env, worker, q, agent);
  };
}
function sessionFilter(q: ContextCommand) {
  return q.sessionId ?? 0;
}
function scoped(
  env: Environment,
  worker: Worker,
  q: ContextCommand,
  agent: AgentId,
): ContextResult {
  const { offset = 0, query = '' } = q;
  switch (q.action) {
    case 'policy':
      return { policy: env.repo.policy(agent) };
    case 'savePolicy': {
      if (!q.policy) return invalid();
      env.repo.configure(agent, q.policy, !q.policy.summaries);
      return { policy: q.policy };
    }
    case 'list': {
      const rows = env.repo.list(agent, sessionFilter(q), offset, query);
      return { summaries: rows.slice(0, 20), nextOffset: rows.length > 20 ? offset + 20 : null };
    }
    case 'inspect':
      return inspection(env, agent, q);
    case 'preview':
      return {
        inspection: diagnosticView(
          compose(env, {
            agent,
            session: 0,
            request: '',
            mode: 'preview',
            message: query,
          }).view,
        ),
      };
    default:
      return env.repo.transaction(() => change(env, worker, q));
  }
}
// Hide a whole block because a credential may span lines. Never modify the agent handover.
function diagnosticView(view: Inspection): Inspection {
  return {
    ...view,
    blocks: view.blocks.map((block) => {
      const hideLabel = sensitive(block.label);
      if (!hideLabel && !sensitive(block.text)) return block;
      return { ...block, label: hideLabel ? '' : block.label, text: '', redacted: true };
    }),
    excluded: view.excluded.filter((reason) => !sensitive(reason)),
  };
}
function dispatch(env: Environment, input: Inputs) {
  const { repo } = env;
  const { session, agent } = input;
  repo.expedite(agent, session);
  const state = repo.session(agent, session);
  if (!state || state.routine) return;
  const mode = state.private ? 'private' : input.mode;
  const selected = compose(env, { ...input, mode });
  if (repo.settings().retentionDays) {
    try {
      repo.transaction(() => repo.record(diagnosticView(selected.view), selected.refs));
    } catch {
      /* A missing diagnostic snapshot must not block chat. */
    }
  }
  return {
    handover: selected.handover,
    valid: () =>
      !!repo.session(agent, session) &&
      compose(env, { ...input, mode }).handover === selected.handover,
  };
}
export function openContext(options: Options) {
  const repo = contextRepository(options.db);
  const store = openMemoryStore(options.db);
  const env = { ...options, repo, store };
  const worker = createWorker(repo, options.now);
  return {
    ...worker,
    outcome: outcomes(repo, options.now),
    store,
    cancel: repo.cancel,
    command: commands(env, worker),
    tool: (agent: AgentId, input: MemoryTool) => tool(env, agent, input, options.running?.(agent)),
    toolsEnabled: (agent: AgentId, id: number) => toolsEnabled(repo, agent, id),
    dispatch: (input: Inputs) => dispatch(env, input),
    wait: (agent: AgentId, id: number, stopped = () => false) =>
      awaitHandover(repo, agent, id, { process: worker.process, stopped }),
  };
}
export type ContextService = ReturnType<typeof openContext>;
