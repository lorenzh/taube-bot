import type { AgentId } from '@taube-bot/shared/contracts';
import type { LiveOutput } from '@taube-bot/agent-api/contracts';

interface Viewer {
  runId: string | null;
  text: string;
  expires: number;
  timer: ReturnType<typeof setTimeout>;
}
export function liveOutput(now: () => number = Date.now) {
  const viewers = new Map<AgentId, Viewer>();
  const clear = (id: AgentId) => {
    clearTimeout(viewers.get(id)?.timer);
    viewers.delete(id);
  };
  function watch(id: AgentId) {
    const previous = viewers.get(id);
    const active = previous && previous.expires > now() ? previous : undefined;
    clear(id);
    const viewer = {
      runId: active?.runId ?? null,
      text: active?.text ?? '',
      expires: now() + 10000,
      timer: setTimeout(() => clear(id), 10000).unref(),
    };
    viewers.set(id, viewer);
    return viewer.text;
  }
  function receive(id: AgentId, event: LiveOutput) {
    const viewer = viewers.get(id);
    if (!viewer || viewer.expires <= now()) return false;
    if (event.action === 'start') {
      viewer.runId = event.runId;
      viewer.text = event.text + '\n';
      return true;
    }
    if (viewer.runId !== event.runId) return false;
    viewer.text = (viewer.text + event.text).slice(-32768);
    if (event.action === 'end') viewer.runId = null;
    return true;
  }
  return { clear, watch, receive };
}
