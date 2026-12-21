// Test helper; not part of the public API. A browser tab: cookie jar, own Origin, fixed address.
import type { RequestIpSource } from '@taube-bot/platform/server-kit';

export interface Browser {
  get(path: string): Promise<Response>;
  post(path: string, body: unknown): Promise<Response>;
  delete(path: string): Promise<Response>;
  cookie(name: string): string | undefined;
  setCookieHeaders(): readonly string[];
}

/** The part of a Hono app the browser calls. */
interface RequestTarget {
  request(input: string, init: RequestInit, env: RequestIpSource): Response | Promise<Response>;
}

/** Keeps the cookies a response sets, as a browser would; answers the Set-Cookie lines. */
function storeCookies(jar: Map<string, string>, response: Response): string[] {
  const lines = response.headers.getSetCookie();
  for (const line of lines) {
    const [pair = ''] = line.split(';');
    const [name = '', value = ''] = pair.split('=');
    if (value === '' || /max-age=0/i.test(line)) jar.delete(name);
    else jar.set(name, value);
  }
  return lines;
}

export function createBrowser(
  app: RequestTarget,
  {
    origin,
    address = '203.0.113.7',
    headers: extraHeaders = {},
  }: { origin: string; address?: string; headers?: Record<string, string> },
): Browser {
  const jar = new Map<string, string>();
  let lastSetCookies: string[] = [];
  const env: RequestIpSource = { requestIP: () => ({ address }) };

  const send = async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    for (const [name, value] of Object.entries(extraHeaders)) headers.set(name, value);
    headers.set('origin', origin);
    headers.set('cookie', [...jar].map(([name, value]) => `${name}=${value}`).join('; '));
    const response = await app.request(`${origin}${path}`, { ...init, headers }, env);
    lastSetCookies = storeCookies(jar, response);
    return response;
  };

  return {
    get: (path) => send(path),
    post: (path, body) =>
      send(path, {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'content-type': 'application/json' },
      }),
    delete: (path) => send(path, { method: 'DELETE' }),
    cookie: (name) => jar.get(name),
    setCookieHeaders: () => lastSetCookies,
  };
}
