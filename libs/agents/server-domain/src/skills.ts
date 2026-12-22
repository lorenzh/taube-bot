import { TAUBE_AGENT_ID } from '@taube-bot/agents/contracts';
import {
  SkillProposal,
  SkillsCommand,
  SkillsTool,
  type SkillsResult,
} from '@taube-bot/agents/contracts/skills';
import {
  createSkillInstaller,
  skillStore,
  type SkillInstaller,
  type SkillStore,
} from '@taube-bot/agents/server-data';
import type { Database } from '@taube-bot/platform/db';
import { SkillError, GLOBAL, required, skillView } from './skill-view';
import { publishSkills } from './skill-files';
import { inspect, localBundle } from './skill-source';

interface Setup {
  db: Database;
  dataDir: string;
  installer: SkillInstaller;
  ids(): string[];
  now(): string;
}
type Change = {
  scope: string;
  name: string;
  action: string;
  stamp: string;
  source: string;
  ref: string;
};
type Context = Setup & { store: SkillStore };
function scopeOf(ctx: Context, input: SkillsCommand, actor?: string) {
  const scope = required(input.scope ?? actor);
  if (actor && actor !== TAUBE_AGENT_ID && actor !== scope) throw Error('Forbidden');
  if (scope !== GLOBAL && !ctx.ids().includes(scope)) throw new SkillError('missing');
  return scope;
}
function target(ctx: Context, input: SkillsCommand, actor?: string) {
  const scope = scopeOf(ctx, input, actor);
  const { action } = input;
  const name = required(input.name);
  const view = skillView(ctx.store, scope);
  const entry = view.find(name)?.item;
  if (entry?.scope === '@system') throw new SkillError('invalid');
  if (input.version !== undefined && action !== 'restore' && entry?.version !== input.version)
    throw new SkillError('conflict');
  checkEntry(input, scope, entry);
  return { scope, name, action, stamp: view.stamp(name), entry, view };
}
function checkEntry(
  { action, version }: SkillsCommand,
  scope: string,
  entry?: { scope: string; version: number },
) {
  if (!entry) return;
  if (action === 'install' && entry.scope === scope) throw new SkillError('conflict');
  if (action === 'save' && entry.scope === scope && !version) throw new SkillError('conflict');
}
function toggle(change: ReturnType<typeof target>) {
  const { entry, action, view, name } = change;
  const current = required(entry);
  if (action === 'remove' && !current.inherited) return { bundle: null, enabled: null };
  if (action !== 'disable' && action !== 'enable') throw new SkillError('invalid');
  const enabled = action === 'enable';
  if (current.enabled === enabled) throw new SkillError('conflict');
  if (current.inherited && view.defaultEnabled(name) === enabled)
    return { bundle: null, enabled: null };
  return { bundle: current.inherited ? null : view.get(name), enabled };
}
function savedState({ entry, scope }: ReturnType<typeof target>) {
  return entry?.scope === scope ? entry.enabled : true;
}
async function candidate(ctx: Context, input: SkillsCommand, change: ReturnType<typeof target>) {
  const { action, entry, view, name } = change;
  if (action === 'save')
    return {
      bundle: localBundle(input),
      enabled: savedState(change),
    };
  if (action === 'restore')
    return { bundle: view.get(name, required(input.version)), enabled: true };
  if (action !== 'install' && action !== 'update') return toggle(change);
  const source = action === 'install' ? input.source : required(entry).source;
  if (action === 'update' && entry?.inherited) throw new SkillError('invalid');
  const bundle = required((await inspect(ctx.installer, { ...input, source })).bundle);
  return { bundle, enabled: action === 'install' || required(entry).enabled };
}
function propose(ctx: Context, change: Change, agentId: string) {
  const pending = ctx.store.pending().filter((p) => p.agentId === agentId);
  const same = pending.find(
    (p) =>
      p.scope === change.scope &&
      p.name === change.name &&
      p.stamp === change.stamp &&
      p.action === change.action &&
      p.source === change.source &&
      p.ref === change.ref,
  );
  if (same) return { proposals: [SkillProposal.parse(same)] };
  if (pending.length >= 12) throw new SkillError('limit');
  return {
    proposals: [
      SkillProposal.parse(ctx.store.submit({ ...change, agentId, createdAt: ctx.now() })),
    ],
  };
}
function apply(
  ctx: Context,
  change: Change,
  value: Awaited<ReturnType<typeof candidate>>,
  id?: number,
) {
  const { scope, name } = change;
  const publish = () => {
    for (const agent of scope === GLOBAL ? ctx.ids() : [scope])
      publishSkills(ctx.dataDir, ctx.store, agent);
  };
  try {
    ctx.db.$client.transaction(() => {
      if (id !== undefined) ctx.store.close(id, 'approved');
      ctx.store.save({ scope, name, ...value, updatedAt: ctx.now() });
      publish();
    })();
  } catch (error) {
    publish();
    throw error;
  }
  return {};
}
async function mutate(
  ctx: Context,
  input: SkillsCommand,
  actor?: string,
  approval?: { id: number; stamp: string },
) {
  const selection = target(ctx, input, actor);
  const { scope, name, action, stamp, entry } = selection;
  if (approval && stamp !== approval.stamp) throw new SkillError('conflict');
  const value = await candidate(ctx, input, selection);
  const { source, ref } = required(value.bundle ?? entry);
  const change = { scope, name, action, stamp, source, ref };
  if (target(ctx, input, actor).stamp !== stamp) throw new SkillError('conflict');
  if (actor && !ctx.ids().includes(actor)) throw new SkillError('missing');
  if (actor) return propose(ctx, change, actor);
  return apply(ctx, change, value, approval?.id);
}
function decide(ctx: Context, input: SkillsCommand) {
  const row = required(ctx.store.get(required(input.id)));
  if (row.status !== 'pending') throw new SkillError('conflict');
  if (input.action === 'reject') {
    ctx.store.close(row.id, 'rejected');
    return {};
  }
  const { scope, name, source, action, ref } = row;
  const revision = ['update', 'install'].includes(action) ? { ref } : {};
  return mutate(
    ctx,
    SkillsCommand.parse({ scope, name, action, source, ...revision }),
    undefined,
    row,
  );
}
function status(ctx: Context, input: SkillsCommand, actor?: string) {
  const rows = input.id ? [ctx.store.get(input.id)] : ctx.store.pending();
  const visible = rows.filter(
    (p) => p && (!actor || p.agentId === actor) && (!input.scope || input.scope === p.scope),
  );
  return { proposals: visible.map((p) => SkillProposal.parse(p)) };
}
async function execute(ctx: Context, input: SkillsCommand, actor?: string): Promise<SkillsResult> {
  switch (input.action) {
    case 'search':
      return { hits: await ctx.installer.search(required(input.query)) };
    case 'inspect':
      return inspect(ctx.installer, input);
    case 'status':
      return status(ctx, input, actor);
    case 'approve':
    case 'reject':
      return decide(ctx, input);
    case 'list':
      return { items: skillView(ctx.store, scopeOf(ctx, input, actor)).entries.map((e) => e.item) };
    case 'get':
      return {
        bundle: skillView(ctx.store, scopeOf(ctx, input, actor)).get(
          required(input.name),
          input.version,
        ),
      };
    case 'history':
      return {
        items: skillView(ctx.store, scopeOf(ctx, input, actor)).history(required(input.name)),
      };
    default:
      return mutate(ctx, input, actor);
  }
}
export function openSkills(
  setup: Omit<Setup, 'installer' | 'ids'> & Partial<Pick<Setup, 'ids' | 'installer'>>,
) {
  const store = skillStore(setup.db);
  const ctx = {
    ...setup,
    installer: setup.installer ?? createSkillInstaller(),
    store,
    ids: setup.ids ?? store.ids,
  };
  const prepare = (id: string) => publishSkills(ctx.dataDir, ctx.store, id);
  for (const id of ctx.ids()) prepare(id);
  async function run(value: unknown, actor?: string) {
    try {
      if (actor !== undefined && !ctx.ids().includes(actor)) throw Error('Unknown requester');
      const input = actor === undefined ? SkillsCommand.parse(value) : SkillsTool.parse(value);
      return await execute(ctx, input, actor);
    } catch (error) {
      return { error: error instanceof SkillError ? error.code : 'skills_failed' };
    }
  }
  return {
    prepare,
    owner: (input: SkillsCommand) => run(input),
    tool: (agent: string, input: SkillsTool) => run(input, agent),
  };
}
