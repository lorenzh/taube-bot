import { Injectable } from '@angular/core';
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';

export interface LiveSettings {
  terminal: boolean;
  desktop: boolean;
  browser: boolean;
  computer: boolean;
  takeover: boolean;
  resolution: string;
  idleMinutes: number;
}

export interface Activity {
  liveOutput?: string;
  requestId: string | null;
  tools: {
    index: number;
    title: string;
    kind: string;
    status: string;
    startedAt: string;
    finishedAt: string | null;
  }[];
}
export interface Listing {
  entries: { name: string; kind: 'file' | 'directory'; size: number }[];
  truncated: boolean;
}

const base = (id: string) => '/api/live/' + encodeURIComponent(id) + '/';
async function send(path: string, signal: AbortSignal, body?: unknown, method = 'POST') {
  const init: RequestInit = { signal, cache: 'no-store', redirect: 'error' };
  if (body !== undefined)
    Object.assign(init, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  return fetch(path, init);
}
async function request(path: string, signal: AbortSignal, body?: unknown, method = 'POST') {
  const response = await send(path, signal, body, method);
  if (!response.ok) throw new Error(String(response.status));
  return response;
}
@Injectable({ providedIn: 'root' })
export class LiveApi {
  async unlock(signal: AbortSignal) {
    const { startAuthentication } = await import('@simplewebauthn/browser');
    const optionsJSON: PublicKeyCredentialRequestOptionsJSON = await (
      await request('/api/live-auth/options', signal, {})
    ).json();
    signal.throwIfAborted();
    const assertion = await startAuthentication({ optionsJSON });
    await request('/api/live-auth/verify', signal, assertion);
  }
  async status(
    id: string,
    signal: AbortSignal,
  ): Promise<{
    authorized: boolean;
    running: boolean;
    startId: number | null;
    stopState?: 'pending' | 'failed';
  }> {
    return (await request(base(id) + 'status', signal)).json();
  }
  async settings(id: string, signal: AbortSignal, value?: LiveSettings): Promise<LiveSettings> {
    if (value) {
      const { authorized } = await this.status(id, signal);
      signal.throwIfAborted();
      if (!authorized) await this.unlock(signal);
      signal.throwIfAborted();
    }
    return (await request(base(id) + 'settings', signal, value, 'PUT')).json();
  }
  async activity(id: string, signal: AbortSignal, watch: boolean): Promise<Activity> {
    return (await request(base(id) + (watch ? 'activity?watch=1' : 'activity'), signal)).json();
  }
  async start(id: string, signal: AbortSignal) {
    await request(base(id) + 'start', signal, {});
  }
  async stop(
    id: string,
    startId: number,
    signal: AbortSignal,
  ): Promise<'stopped' | 'locked' | 'changed' | 'busy' | 'failed'> {
    const response = await send(base(id) + 'stop', signal, { startId });
    if (response.status === 204) return 'stopped';
    if (response.status === 403) return 'locked';
    if (response.status === 409) {
      const { error }: { error: unknown } = await response.json();
      if (error === 'busy' || error === 'changed') return error;
    }
    return 'failed';
  }
  async close(id: string, tab: number, signal: AbortSignal) {
    await request(base(id) + 'close', signal, { tab });
  }
  async files(id: string, path: string, signal: AbortSignal): Promise<Listing> {
    return (await request(base(id) + 'files?path=' + encodeURIComponent(path), signal)).json();
  }
  download(id: string, path: string) {
    return base(id) + 'download?path=' + encodeURIComponent(path);
  }
  async preview(id: string, path: string, signal: AbortSignal) {
    const response = await request(this.download(id, path), signal);
    const bytes = await response.blob();
    const limit = 128 * 1024;
    return { text: await bytes.slice(0, limit).text(), truncated: bytes.size > limit };
  }
  socket(id: string, path: string) {
    const url = new URL(base(id) + path, location.origin);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return url.href;
  }
}
