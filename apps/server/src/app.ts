import { Hono } from 'hono';

export const HEALTH_PATH = '/api/health';

export interface HealthResponse {
  status: 'ok';
}

export function createApp(): Hono {
  const app = new Hono();
  app.get(HEALTH_PATH, (c) => c.json<HealthResponse>({ status: 'ok' }));
  return app;
}
