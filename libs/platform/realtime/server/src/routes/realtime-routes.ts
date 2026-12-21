import { upgradeWebSocket } from '@hono/bun';
import { REALTIME_ERROR, ResumeQuery } from '@taube-bot/platform/realtime/contracts';
import { hasAllowedOrigin, SERVER_KIT_ERROR } from '@taube-bot/platform/server-kit';
import { err, parseInput, type Result } from '@taube-bot/shared/contracts';
import { Hono, type Context } from 'hono';
import type { WSEvents } from 'hono/ws';
import type { RealtimeConnection, RealtimeConnections } from '../hub/realtime-hub';

const UPGRADE_REQUIRED = 426;

type RefusalCode =
  | typeof SERVER_KIT_ERROR.originForbidden
  | typeof REALTIME_ERROR.invalidResume
  | typeof REALTIME_ERROR.unauthenticated;

const REFUSAL_STATUS = {
  [SERVER_KIT_ERROR.originForbidden]: 403,
  [REALTIME_ERROR.invalidResume]: 400,
  [REALTIME_ERROR.unauthenticated]: 401,
} as const satisfies Record<RefusalCode, number>;

export interface RealtimeRoutesOptions {
  readonly hub: RealtimeConnections;
  /** `PUBLIC_ORIGIN`: the only origin that may open the WebSocket (spec §11.5). */
  readonly publicOrigin: string;
  /** The session check of the auth domain for the headers of a request. */
  readonly isSignedIn: (headers: Headers) => Promise<boolean>;
}

/** Checks the upgrade request: origin, resume values, then the session (spec §11.5). */
async function checkUpgrade(
  c: Context,
  { publicOrigin, isSignedIn }: RealtimeRoutesOptions,
): Promise<Result<ResumeQuery, RefusalCode>> {
  if (!hasAllowedOrigin(c.req.raw, publicOrigin)) return err(SERVER_KIT_ERROR.originForbidden);
  const resume = parseInput(ResumeQuery, c.req.query());
  if (!resume.ok) return err(REALTIME_ERROR.invalidResume);
  if (!(await isSignedIn(c.req.raw.headers))) return err(REALTIME_ERROR.unauthenticated);
  return resume;
}

function connectionEvents(
  hub: RealtimeRoutesOptions['hub'],
  resume: ResumeQuery,
  isSignedIn: () => Promise<boolean>,
): WSEvents {
  let connection: RealtimeConnection | undefined;
  return {
    onOpen(_event, ws) {
      connection = {
        send: (text) => ws.send(text),
        close: (code, reason) => ws.close(code, reason),
        isSignedIn,
      };
      hub.open(connection, resume);
    },
    onClose() {
      if (connection !== undefined) hub.close(connection);
    },
  };
}

/** `GET /ws`: the WebSocket of the app (spec §11.5). Mount it at `REALTIME_PATH`. */
export function createRealtimeRoutes(options: RealtimeRoutesOptions): Hono {
  const app = new Hono();
  app.get('/', async (c) => {
    if (c.req.header('upgrade')?.toLowerCase() !== 'websocket') {
      return c.body(null, UPGRADE_REQUIRED);
    }
    const resume = await checkUpgrade(c, options);
    if (!resume.ok) {
      return c.json({ code: resume.code }, REFUSAL_STATUS[resume.code], {
        'Cache-Control': 'no-store',
      });
    }
    // The cookie of the upgrade request checks the session again at every heartbeat.
    const headers = new Headers(c.req.raw.headers);
    const events = connectionEvents(options.hub, resume.value, () => options.isSignedIn(headers));
    return upgradeWebSocket(c, events);
  });
  return app;
}
