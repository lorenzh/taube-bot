import { VISIBLE_BROWSER } from './turn/prompt';
import { afterEach, beforeEach, expect, it } from 'bun:test';
import { AgentId } from '@taube-bot/shared/contracts';
import { AGENT, until } from './testing/chat-test-setup';
import { fixture } from './testing/context-fixture';

let t: ReturnType<typeof fixture>;
beforeEach(() => {
  t = fixture();
});
afterEach(() => t.close());

async function begin(content: string, options: { resume?: number; blank?: boolean } = {}) {
  const run = 'run-' + (t.fake.runs.size + (options.resume && t.fake.options.loadFails ? 2 : 1));
  const target = options.resume
    ? { mode: 'continue' as const, chatSessionId: options.resume, explicitResume: true }
    : { mode: 'new' as const, withoutMemory: options.blank };
  const sent = t.chat.send(AGENT, { content, ...target });
  if (!sent.ok) throw Error(sent.code);
  await until(() => t.fake.run(run)?.watchers.length === 1, 100000);
  const requestId = sent.value.requestId;
  const prompt = t.fake.calls.filter((c) => c.prompt !== undefined).at(-1)?.prompt;
  const inspect = async () =>
    (await t.context.command({ action: 'inspect', agentId: AGENT, requestId })).inspection;
  async function finish() {
    t.fake.say(run, 'Confirmed ' + content);
    t.fake.finish(run);
    await until(() => t.queue.findByRequestId(requestId)?.status === 'done');
  }
  return { prompt, finish, inspect };
}

const pin = {
  action: 'save',
  scope: AGENT,
  key: 'Preference',
  text: 'By rail',
  pinned: true,
} as const;
const archive = { action: 'search', type: 'summary', query: 'Aurora' } as const;

it('records exactly the injected blocks on fresh dispatch and leaves native follow-ups free of duplicate memories', async () => {
  await (await begin('Aurora itinerary')).finish();
  expect(t.context.store.command(pin).error).toBeNull();
  const next = await begin('Plan the morning');
  expect(next.prompt).toContain('Aurora itinerary');
  expect(next.prompt).toContain('By rail');
  expect(next.prompt).toContain('Plan the morning');
  expect(t.tools).toEqual([true, true]);
  const view = await next.inspect();
  expect(view?.mode).toBe('fresh');
  const injected = view?.blocks.filter((b) => b.kind === 'memory' || b.kind === 'summary') ?? [];
  expect(injected).toHaveLength(2);
  for (const block of injected) expect(next.prompt).toContain(block.text);
  await next.finish();
  const resumed = await begin('More', { resume: 2 });
  expect((await resumed.inspect())?.mode).toBe('resume');
  expect(resumed.prompt).not.toContain('By rail');
  expect(resumed.prompt).not.toContain('Aurora itinerary');
  await resumed.finish();
});

it('keeps a private session private through native resume and out of later summaries and search', async () => {
  t.context.store.command(pin);
  await (await begin('Aurora')).finish();
  const hidden = await begin('Confidential weekend', { blank: true });
  expect(hidden.prompt).toBe(VISIBLE_BROWSER + '\n\nConfidential weekend');
  expect((await hidden.inspect())?.mode).toBe('private');
  expect(t.context.tool(AGENT, archive).error).toBe('missing');
  await hidden.finish();
  const resumed = await begin('Confidential details', { resume: 2 });
  expect(t.context.tool(AGENT, { action: 'get', id: 1 }).error).toBe('missing');
  expect(t.tools).toEqual([true, false, false]);
  await resumed.finish();
  expect(t.context.schedule(AGENT, 2, 0)).toBeFalse();
  const next = await begin('Continue normally');
  expect(next.prompt).not.toContain('Confidential');
  expect(next.prompt).toContain('Aurora');
  expect(t.context.tool(AGENT, { ...archive, query: 'Confidential' }).items).toEqual([]);
  await next.finish();
});

it('recovers a failed native resume from only the selected conversation', async () => {
  await (await begin('Aurora')).finish();
  await (await begin('Other conversation')).finish();
  t.context.store.command(pin);
  t.fake.options.loadFails = true;
  const recovered = await begin('Continue', { resume: 1 });
  expect(recovered.prompt).toContain('Aurora');
  expect(recovered.prompt).not.toContain('Other conversation');
  expect(recovered.prompt).not.toContain('By rail');
  expect(await recovered.inspect()).toMatchObject({ mode: 'fallback', sessionId: 1 });
  await recovered.finish();
});

it('ages summaries out of dispatch but keeps them searchable during authorized turns', async () => {
  for (const text of ['Aurora', 'Beta', 'Gamma', 'Delta']) await (await begin(text)).finish();
  expect(t.context.tool(AGENT, archive).error).toBe('missing');
  const current = await begin('Newest');
  expect(current.prompt).not.toContain('Aurora');
  expect(current.prompt).toContain('Delta');
  expect(t.context.tool(AGENT, archive).items).toMatchObject([{ id: -1, author: '@summary' }]);
  expect(t.context.tool(AGENT, { action: 'get', id: -1 }).items[0]?.text).toContain('Aurora');
  expect(t.context.tool(AGENT, { ...archive, scope: 'global' }).items).toEqual([]);
  expect(t.context.tool(AgentId.parse('another'), archive).error).toBe('missing');
  expect((await current.inspect())?.tools).toHaveLength(3);
  await t.context.command({
    action: 'savePolicy',
    agentId: AGENT,
    policy: { tools: false, summaries: true, injection: true },
  });
  expect(t.context.tool(AGENT, archive).error).toBe('missing');
  await current.finish();
});

it('expires diagnostic snapshots independently of the summary archive', async () => {
  const source = await begin('Aurora');
  await source.finish();
  expect(await source.inspect()).toBeDefined();
  t.clock.advance(31 * 86400000);
  await t.context.process();
  expect(await source.inspect()).toBeUndefined();
  expect((await t.context.command({ action: 'list', agentId: AGENT })).summaries).toHaveLength(1);
});

it('removes dependent inspection copies and archive hits after deleting a source session', async () => {
  await (await begin('Aurora')).finish();
  const next = await begin('Other');
  await next.finish();
  expect((await next.inspect())?.blocks.some((b) => b.kind === 'summary')).toBeTrue();
  expect(t.chat.deleteSession(AGENT, 1).ok).toBeTrue();
  expect(await next.inspect()).toBeUndefined();
  const turn = await begin('Later');
  expect(turn.prompt).not.toContain('Aurora');
  expect(t.context.tool(AGENT, archive).items).toHaveLength(0);
  await turn.finish();
});

it('invalidates retained inspections after a pinned fact is permanently deleted', async () => {
  const saved = t.context.store.command(pin).items[0];
  if (!saved) throw Error('Missing fixture');
  const turn = await begin('Morning');
  await turn.finish();
  expect(turn.prompt).toContain('By rail');
  t.context.store.command({ action: 'delete', id: saved.id, version: saved.version });
  expect(await turn.inspect()).toBeUndefined();
});

it('records the dispatched backend, accepted state, elapsed time and stable section anchors', async () => {
  const agent = t.agents.get(AGENT);
  if (!agent) throw Error('Missing fixture');
  t.agents.set(AGENT, { ...agent, backend: 'claude' });
  const first = await begin('First');
  expect(await first.inspect()).toMatchObject({
    status: 'accepted',
    sectionId: 1,
    backend: 'claude',
  });
  expect((await first.inspect())?.durationMs).toBeUndefined();
  t.clock.advance(1375);
  await first.finish();
  expect(await first.inspect()).toMatchObject({ status: 'completed', durationMs: 1375 });
  const contiguous = await begin('Next', { resume: 1 });
  expect((await contiguous.inspect())?.sectionId).toBe(1);
  await contiguous.finish();
  await (await begin('Interlude')).finish();
  const resumed = await begin('Again', { resume: 1 });
  expect(await resumed.inspect()).toMatchObject({ sectionId: 7, sessionId: 1 });
  await resumed.finish();
});

async function failedDispatch() {
  const sent = t.chat.send(AGENT, { mode: 'new', content: 'First' });
  if (!sent.ok) throw Error(sent.code);
  const requestId = sent.value.requestId;
  await until(() => t.queue.findByRequestId(requestId)?.status === 'failed');
  return (await t.context.command({ action: 'inspect', agentId: AGENT, requestId })).inspection;
}

it('records a refused login with a translated error code', async () => {
  t.fake.options.authRequired = true;
  expect(await failedDispatch()).toMatchObject({
    status: 'failed',
    errorCode: 'chat.login-expired',
    durationMs: 0,
    sectionId: 1,
  });
});

it('keeps lost receipts distinct from a definite refusal', async () => {
  t.fake.options.loseReceipts = 2;
  expect(await failedDispatch()).toMatchObject({
    status: 'uncertain',
    errorCode: 'chat.dispatch-uncertain',
  });
});

it('finishes the inspection when stopped and retains tool metadata', async () => {
  const active = await begin('First');
  t.context.tool(AGENT, archive);
  t.clock.advance(420);
  expect(t.chat.stop(AGENT).ok).toBeTrue();
  await until(() => t.chat.page(AGENT, { limit: 2 }).messages.length === 2);
  const view = await active.inspect();
  expect(view).toMatchObject({ status: 'aborted', durationMs: 420 });
  expect(view?.tools).toHaveLength(1);
});

it('does not lose an accepted receipt or suppress the answer after a diagnostic write error', async () => {
  const broken = () => {
    throw Error('Synthetic inspection failure');
  };
  t.context.outcome.dispatched = broken;
  t.context.outcome.finish = broken;
  const turn = await begin('First');
  await turn.finish();
  expect(t.chat.page(AGENT, { limit: 2 }).messages.at(-1)).toMatchObject({
    role: 'agent',
    status: 'complete',
    text: 'Confirmed First',
  });
  expect(t.fake.runs.size).toBe(1);
});

it('does not recreate a snapshot expired before the answer arrived', async () => {
  const turn = await begin('Pending');
  await t.context.command({
    action: 'saveSettings',
    settings: {
      enabled: true,
      backend: 'local',
      model: 'extractive',
      effort: 'default',
      window: 3,
      budget: 800,
      retentionDays: 0,
    },
  });
  expect(await turn.inspect()).toBeUndefined();
  await turn.finish();
  expect(await turn.inspect()).toBeUndefined();
});

it('keeps visible browser rules in fresh and resumed turns and their inspections', async () => {
  const fresh = await begin('Check the page');
  expect(fresh.prompt).toContain('built-in browser MCP');
  expect(fresh.prompt).toContain('visible XFCE');
  expect(fresh.prompt).toContain('headless');
  expect(fresh.prompt).toContain('desktop.manual-control');
  await fresh.finish();
  const resumed = await begin('Continue', { resume: 1 });
  expect(resumed.prompt).toContain(VISIBLE_BROWSER);
  const blocks = (await resumed.inspect())?.blocks;
  expect(blocks?.some((b) => b.kind === 'notice' && b.text.includes(VISIBLE_BROWSER))).toBeTrue();
  await resumed.finish();
});

it('filters deleted values from the pending excerpt, dispatch and agent summary tools', async () => {
  await (await begin('Aurora')).finish();
  const saved = t.context.store.command({ ...pin, text: 'Aurora' }).items[0];
  if (!saved) throw Error('Missing fixture');
  const preview = async () =>
    (await t.context.command({ action: 'preview', agentId: AGENT })).inspection;
  expect((await preview())?.blocks.some((b) => b.kind === 'fallback')).toBeTrue();
  t.context.store.command({ action: 'delete', id: saved.id, version: 1 });
  expect((await preview())?.blocks.some((b) => b.kind === 'fallback')).toBeFalse();
  const next = await begin('Other');
  expect(next.prompt).not.toContain('Aurora');
  expect(t.context.tool(AGENT, archive).items).toHaveLength(0);
  expect(t.context.tool(AGENT, { action: 'get', id: -1 }).error).toBe('missing');
  await next.finish();
});

it('suppresses the cited exchange even when the pending or rejected fact is paraphrased', async () => {
  const first = await begin('Aurora rides on trains');
  const suggestion = t.context.tool(AGENT, {
    action: 'propose',
    scope: 'agent',
    key: 'Transport',
    text: 'Rail travel',
    sourceId: 1,
  }).items[0];
  if (!suggestion) throw Error('Missing proposal');
  await first.finish();
  const view = (await t.context.command({ action: 'preview', agentId: AGENT })).inspection;
  expect(view?.blocks.some((b) => b.kind === 'fallback')).toBeFalse();
  t.context.store.command({ action: 'reject', id: suggestion.id, version: suggestion.version });
  const next = await begin('New session');
  expect(next.prompt).not.toContain('Aurora');
  expect(t.context.tool(AGENT, archive).items).toHaveLength(0);
  await next.finish();
});
