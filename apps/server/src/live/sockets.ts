import type { WSContext, WSEvents } from 'hono/ws';
import { Bridge, type Connection } from './bridge';
import type { AgentId } from '@taube-bot/shared/contracts';

export function liveSockets() {
  const bridges = new Set<Bridge>();
  function close(agent: AgentId, session?: string, tab?: number) {
    for (const bridge of bridges) {
      const info = bridge.options;
      if (info.agent !== agent) continue;
      if (session !== undefined && session !== info.session) continue;
      if (tab !== undefined && (tab !== info.tab || info.mode !== 'terminal')) continue;
      bridge.stop();
    }
  }
  function acquire(options: Connection) {
    const same = [...bridges].filter((b) => b.options.agent === options.agent);
    if (options.mode === 'terminal') {
      const existing = same.find(
        (b) =>
          b.options.mode === 'terminal' &&
          b.options.session === options.session &&
          b.options.tab === options.tab,
      );
      if (existing) return existing;
    } else {
      for (const b of same.filter((b) => b.options.mode !== 'terminal')) {
        if (b.options.session !== options.session) return;
        b.stop();
      }
    }
    if (bridges.size >= 16 || same.length >= 8) return;
    const bridge: Bridge = new Bridge(options, () => bridges.delete(bridge));
    bridges.add(bridge);
    return bridge;
  }
  return { close, events: (connection: Connection) => events(() => acquire(connection)) };
}
function events(get: () => Bridge | undefined): WSEvents {
  let bridge: Bridge | undefined;
  let socket: WSContext | undefined;
  function disconnect() {
    if (socket) bridge?.detach(socket);
  }
  return {
    onOpen(_event, ws) {
      socket = ws;
      bridge = get();
      if (!bridge) return ws.close(1013);
      bridge.attach(ws);
    },
    onMessage(event) {
      if (!socket) return;
      const data = event.data;
      if (typeof data === 'string' || data instanceof ArrayBuffer) bridge?.receive(socket, data);
      else socket.close(1003);
    },
    onClose: disconnect,
    onError: disconnect,
  };
}
