import { describe, expect, it } from 'bun:test';
import { createApp, HEALTH_PATH } from './app';

describe('createApp', () => {
  it('answers the health check', async () => {
    const response = await createApp().request(HEALTH_PATH);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('answers unknown paths with 404', async () => {
    const response = await createApp().request('/api/unknown');

    expect(response.status).toBe(404);
  });
});
