import { INBOUND_MESSAGE_LIMIT_BYTES } from './websocket-handler';
import { upgradeWebSocket } from '@hono/bun';
import { REALTIME_ERROR, ResumeQuery } from '@taube-bot/platform/realtime/contracts';
import { hasAllowedOrigin, SERVER_KIT_ERROR } from '@taube-bot/platform/server-kit';
import { err, ok, parseInput, type Result } from '@taube-bot/shared/contracts';
import { Hono, type Context } from 'hono';
import type { WSEvents } from 'hono/ws';
import type { Admission, RealtimeConnection, RealtimeConnections } from '../hub/realtime-hub';
import { bunConnection, type BunSocket } from './bun-connection';

const UPGRADE_REQUIRED = 426;

type RefusalCode =
  | typeof SERVER_KIT_ERROR.originForbidden
  | typeof REALTIME_ERROR.invalidResume
  | typeof REALTIME_ERROR.unauthenticated
  | typeof REALTIME_ERROR.tooManyConnections;

const REFUSAL_STATUS = {
  [SERVER_KIT_ERROR.originForbidden]: 403,
  [REALTIME_ERROR.invalidResume]: 400,
  [REALTIME_ERROR.unauthenticated]: 401,
  [REALTIME_ERROR.tooManyConnections]: 503,
} as const satisfies Record<RefusalCode, number>;

export interface RealtimeRoutesOptions {
  readonly hub: RealtimeConnections;
  /** `PUBLIC_ORIGIN`: the only origin that may open the WebSocket (spec §11.5). */
  readonly publicOrigin: string;
  /** The session ID for the cookie of a request, `null` without a valid session. */
  readonly session: (headers: Headers) => Promise<string | null>;
}

interface Accepted {
  readonly resume: ResumeQuery;
  readonly admission: Admission;
}

/** Checks the upgrade request: origin, resume values, session, then a free place (spec §11.5). */
async function checkUpgrade(
  c: Context,
  { publicOrigin, session, hub }: RealtimeRoutesOptions,
): Promise<Result<Accepted, RefusalCode>> {
  if (!hasAllowedOrigin(c.req.raw, publicOrigin)) return err(SERVER_KIT_ERROR.originForbidden);
  const resume = parseInput(ResumeQuery, c.req.query());
  if (!resume.ok) return err(REALTIME_ERROR.invalidResume);
  const sessionId = await session(c.req.raw.headers);
  if (sessionId === null) return err(REALTIME_ERROR.unauthenticated);
  const admission = hub.admit(sessionId);
  return admission.ok ? ok({ resume: resume.value, admission: admission.value }) : admission;
}

function connectionEvents(
  hub: RealtimeConnections,
  { resume, admission }: Accepted,
  isSignedIn: () => Promise<boolean>,
): WSEvents<BunSocket> {
  let connection: RealtimeConnection | undefined;
  return {
    onMessage(event, ws) {
      const data = event.data;
      const size =
        typeof data === 'string'
          ? Buffer.byteLength(data)
          : data instanceof Blob
            ? data.size
            : data.byteLength;
      if (size > INBOUND_MESSAGE_LIMIT_BYTES) ws.close(1009);
    },
    onOpen(_event, ws) {
      if (ws.raw === undefined) return;
      connection = bunConnection(ws.raw, isSignedIn);
      admission.open(connection, resume);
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
    const accepted = await checkUpgrade(c, options);
    if (!accepted.ok) {
      return c.json({ code: accepted.code }, REFUSAL_STATUS[accepted.code], {
        'Cache-Control': 'no-store',
      });
    }
    // The cookie of the upgrade request checks the session again at every heartbeat.
    const headers = new Headers(c.req.raw.headers);
    const isSignedIn = async () => (await options.session(headers)) !== null;
    const events = connectionEvents(options.hub, accepted.value, isSignedIn);
    return upgradeWebSocket(c, events).catch(() => {
      // Bun refused the handshake (e.g. no `Sec-WebSocket-Key`); the place was never used.
      accepted.value.admission.cancel();
      return c.body(null, UPGRADE_REQUIRED);
    });
  });
  return app;
}
