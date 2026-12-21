import { ALL_SCOPE } from '@taube-bot/platform/taube';
import type { Context } from './ports';
import { Lifecycle } from './lifecycle';

async function read(ctx: Context, lifecycle: Lifecycle) {
  const { taube, agent, signal } = ctx;
  const snapshot = await taube.listSessions({ agentId: agent, scope: ALL_SCOPE });
  if (snapshot.ok) await lifecycle.snapshot(snapshot.value);
  if (signal.aborted) return;
  const opened = await taube.watchSessions(agent, signal);
  if (!opened.ok) return;
  for await (const item of opened.value.items) {
    if (item.type !== 'value' || signal.aborted) return;
    const event = item.value;
    if (event.type === 'snapshot') await lifecycle.snapshot(event.sessions);
    else if (event.type === 'status') await lifecycle.apply([event.session]);
  }
}

const RETRY_MS = 5000;
export function start(ctx: Context) {
  const lifecycle = new Lifecycle(ctx);
  const watch = () => {
    void read(ctx, lifecycle)
      .catch(() => ctx.logger.error('subagent observation failed', { agentId: ctx.agent }))
      .then(() => {
        if (ctx.signal.aborted) return;
        const retry = ctx.clock.setTimer(() => {
          ctx.signal.removeEventListener('abort', cancel);
          watch();
        }, RETRY_MS);
        const cancel = () => retry.cancel();
        ctx.signal.addEventListener('abort', cancel, { once: true });
      });
  };
  watch();
  return lifecycle;
}
