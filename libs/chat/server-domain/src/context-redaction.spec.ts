import { expect, it } from 'bun:test';
import { AGENT, setupChat, until } from './testing/chat-test-setup';
import { openContext } from './context/service';

it('keeps safe blocks in previews and persisted inspections without retaining credential blocks', async () => {
  const t = setupChat();
  try {
    const context = openContext({
      db: t.db,
      now: () => t.clock.now(),
      instructions: () => ({
        global: 'password=synthetic-fixture\ncontinuation',
        agent: 'Local instructions',
        backend: 'codex',
      }),
    });
    const sent = t.chat.send(AGENT, { mode: 'new', content: 'Travel' });
    if (!sent.ok) throw Error(sent.code);
    await until(() => t.fake.run('run-1')?.watchers.length === 1);
    const request = sent.value.requestId;
    const fallback = 'Bearer synthetic-fixture';
    const result = context.dispatch({
      agent: AGENT,
      request,
      session: 1,
      mode: 'fallback',
      fallback,
      message: 'Travel',
    });
    expect(result?.handover).toContain(fallback);
    const preview = await context.command({ action: 'preview', agentId: AGENT });
    const snapshot = await context.command({
      action: 'inspect',
      agentId: AGENT,
      requestId: request,
    });
    for (const { inspection } of [snapshot, preview]) {
      expect(inspection?.blocks[0]).toMatchObject({ kind: 'global', redacted: true, text: '' });
      expect(inspection?.blocks[1]?.text).toBe('Local instructions');
      expect(JSON.stringify(inspection)).not.toContain('synthetic-fixture');
    }
    const row = t.db.$client.query('SELECT details FROM context_dispatch').get();
    expect(JSON.stringify(row)).not.toContain('synthetic-fixture');
  } finally {
    t.close();
  }
});
