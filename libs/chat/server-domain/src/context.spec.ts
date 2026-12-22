import { it, expect } from 'bun:test';
import { setupChat, AGENT, until } from './testing/chat-test-setup';
import { openContext } from './context/service';
it('ages only completed sessions, guards archive reads and excludes the fourth predecessor', async () => {
  const t = setupChat();
  try {
    const context = openContext({
      db: t.db,
      now: () => t.clock.now(),
      instructions: () => ({ global: 'rules', agent: 'notes', backend: 'codex' }),
    });
    for (let i = 1; i <= 4; i++) {
      t.chat.send(AGENT, { mode: 'new', content: 'Travel ' + i });
      const run = 'run-' + i;
      await until(() => t.fake.run(run)?.watchers.length === 1);
      t.fake.say(run, 'Connection ' + i);
      t.fake.finish(run);
      await until(() => t.chat.page(AGENT, { limit: 20 }).messages.length === i * 2);
      context.schedule(AGENT, i, 0);
      await context.process();
      const preview = await context.command({ action: 'preview', agentId: AGENT });
      expect(preview.inspection?.blocks.filter((x) => x.kind === 'summary')).toHaveLength(
        Math.min(i, 3),
      );
      if (i === 4) expect(JSON.stringify(preview)).not.toContain('Travel 1');
    }
    expect(context.tool(AGENT, { action: 'search', query: 'Travel' }).items).toHaveLength(0);
    expect((await context.command({ action: 'list', agentId: AGENT })).summaries).toHaveLength(4);
  } finally {
    t.close();
  }
});
async function sample(t: ReturnType<typeof setupChat>) {
  t.chat.send(AGENT, { mode: 'new', content: 'Travel' });
  await until(() => t.fake.run('run-1')?.watchers.length === 1);
  t.fake.say('run-1', 'Connection');
  t.fake.finish('run-1');
  await until(() => t.chat.page(AGENT, { limit: 20 }).messages.length === 2);
}
function worker(t: ReturnType<typeof setupChat>) {
  return openContext({
    db: t.db,
    now: () => t.clock.now(),
    instructions: () => ({ global: 'rules', agent: 'notes', backend: 'codex' }),
  });
}
it('discards a delayed generation after a correction and keeps the previous version for inspection', async () => {
  const t = setupChat();
  try {
    await sample(t);
    const context = worker(t);
    const query = { agentId: AGENT, sessionId: 1 };
    await context.command({ ...query, action: 'retry' });
    await context.process();
    await context.command({ ...query, action: 'retry', version: 1 });
    const late = context.process();
    const summary = { topic: 'City', short: 'Later', full: 'Now by bike', sources: [1] };
    await context.command({ ...query, action: 'edit', summary, version: 1 });
    await late;
    const versions = await context.command({ ...query, action: 'list' });
    expect(versions.summaries?.map((v) => v.version)).toEqual([2, 1]);
    expect(versions.summaries?.[0]?.text).toEqual(summary);
    await expect(
      context.command({ ...query, action: 'edit', version: 1, summary }),
    ).rejects.toThrow();
    await expect(
      context.command({
        ...query,
        action: 'edit',
        version: 2,
        summary: { ...summary, sources: [3] },
      }),
    ).rejects.toThrow();
    const save = {
      action: 'save',
      scope: AGENT,
      key: 'Vehicle',
      pinned: true,
      text: 'by bike',
    } as const;
    const { items } = context.store.command(save);
    context.store.command({ ...save, id: items[0]?.id, version: 1, text: 'by bus' });
    const preview = await context.command({ action: 'preview', agentId: AGENT });
    expect(JSON.stringify(preview)).not.toContain('by bike');
    expect(preview.inspection?.excluded.join()).toContain('superseded');
  } finally {
    t.close();
  }
});

it('recovers scheduled work on restart and blocks disabled generation', async () => {
  const t = setupChat();
  try {
    await sample(t);
    const first = worker(t);
    first.schedule(AGENT, 1, 1);
    const context = worker(t);
    const query = { action: 'inspect' as const, agentId: AGENT, sessionId: 1 };
    await context.process();
    expect((await context.command(query)).summaries?.[0]?.status).toBe('pending');
    t.clock.advance(60001);
    await context.process();
    expect((await context.command(query)).summaries?.[0]?.status).toBe('ready');
    context.schedule(AGENT, 1, 1);
    await context.command({
      action: 'savePolicy',
      agentId: AGENT,
      policy: { tools: true, summaries: false, injection: false },
    });
    t.clock.advance(60001);
    await context.process();
    expect((await context.command(query)).summaries).toHaveLength(1);
    await expect(context.command({ ...query, action: 'retry' })).rejects.toThrow();
  } finally {
    t.close();
  }
});
