import { connectCdp } from '../browser/cdp-client';
import { browserTools, runBrowserTool, type BrowserDeps } from '../browser/tools';
import { WHO, type Command } from '../command';
import {
  CDP_SOCKET,
  DEFAULT_GEOMETRY,
  DEFAULT_IDLE_MINUTES,
} from '../desktop/desktop.constants';
import { ensureDesktop, probe, processEnsureDeps } from '../desktop/ensure';
import { mcp } from './mcp';

/** Waits this long for another browser client to finish, and for each CDP answer. */
const TIMEOUTS = { readyTimeoutMs: 30_000, callTimeoutMs: 30_000 } as const;

const desktopBrowser: BrowserDeps = {
  async open() {
    await ensureDesktop(
      { geometry: DEFAULT_GEOMETRY, idleMinutes: DEFAULT_IDLE_MINUTES },
      processEnsureDeps,
    );
    return connectCdp(CDP_SOCKET, TIMEOUTS);
  },
  running: () => probe(CDP_SOCKET),
};

export const browser: Command[] = [
  {
    kind: 'stream',
    path: ['browser', 'mcp'],
    summary: 'Serve tools for the shared desktop browser over MCP stdio.',
    who: WHO.everyAgent,
    spec: { options: [], positionals: [] },
    outputNote: ['One JSON-RPC message per line.'],
    async stream(rest, io) {
      if (rest.length) return 2;
      return mcp(io, {
        name: 'browser',
        tools: browserTools,
        invoke: (_io, action, fields) => runBrowserTool(action, fields, desktopBrowser),
      });
    },
  },
];
