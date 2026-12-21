import type { AuthEngine } from '@taube-bot/auth/server-domain';
import { CHAT_EVENTS } from '@taube-bot/chat/contracts';
import { REALTIME_PATH, type EventCatalog } from '@taube-bot/platform/realtime/contracts';
import { createRealtimeHub, createRealtimeRoutes } from '@taube-bot/platform/realtime/server';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import { SETTINGS_CHANGED, SettingsChanged } from '@taube-bot/settings/contracts';

export { REALTIME_PATH };

/**
 * Payload schema per event type the app receives. Domains add their events here when they
 * publish them (e.g. the chat's deltas); the app's client gets the same catalog.
 */
export const APP_EVENTS = {
  ...CHAT_EVENTS,
  [SETTINGS_CHANGED]: SettingsChanged,
} as const satisfies EventCatalog;

export interface RealtimeStart {
  readonly engine: AuthEngine;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly publicOrigin: string;
}

/** The WebSocket hub and its route; the upgrade checks origin and session (spec §11.5). */
export function startRealtime({ engine, clock, logger, publicOrigin }: RealtimeStart) {
  const hub = createRealtimeHub({ events: APP_EVENTS, clock, logger });
  const session = async (headers: Headers) => (await engine.session(headers))?.sessionId ?? null;
  return { hub, routes: createRealtimeRoutes({ hub, publicOrigin, session }) };
}
