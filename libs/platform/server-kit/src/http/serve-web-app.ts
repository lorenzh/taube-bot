import { CONTENT_SECURITY_POLICY_HEADER } from '@taube-bot/shared/contracts';
import type { Context, MiddlewareHandler } from 'hono';
import { realpathSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { basename, extname, join, resolve, sep } from 'node:path';

/** Paths the server answers itself; the web app never owns them. */
const SERVER_PREFIXES = ['/api', '/ws'] as const;
const INDEX_FILE = 'index.html';
/** Read on every visit, so a new build (and its service worker) reaches the PWA. */
const NEVER_CACHED = new Set([INDEX_FILE, 'theme-init.js', 'ngsw.json', 'ngsw-worker.js']);
/** Angular's output hashing names files such as `main-ABCD1234.js` and `chunk-1ffOxfuZ.js`; their content never changes. */
const HASHED_FILE = /-[A-Za-z0-9]{8,}\.[a-z0-9]+$/;
const NO_CACHE = 'no-cache';
const IMMUTABLE = 'public, max-age=31536000, immutable';

const ownedByServer = (path: string) =>
  SERVER_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

const isBelow = (root: string, file: string) => file.startsWith(`${root}${sep}`);

/** The decoded path, or undefined for one that is malformed, holds NUL or names a dot entry (`.env`, `..`). */
function safePath(path: string): string | undefined {
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return undefined;
  }
  if (decoded.includes('\0')) return undefined;
  return decoded.split('/').some((segment) => segment.startsWith('.')) ? undefined : decoded;
}

function cacheControl(file: string): string | undefined {
  const name = basename(file);
  if (NEVER_CACHED.has(name)) return NO_CACHE;
  return HASHED_FILE.test(name) ? IMMUTABLE : undefined;
}

/** Every file of the web app carries these; the policy is the one of `index.html` plus `frame-ancestors` (spec §10.4). */
const SECURITY_HEADERS = {
  'Content-Security-Policy': CONTENT_SECURITY_POLICY_HEADER,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
} as const;

function fileResponse(file: string): Response {
  const header = cacheControl(file);
  return new Response(Bun.file(file), {
    headers:
      header === undefined ? SECURITY_HEADERS : { ...SECURITY_HEADERS, 'Cache-Control': header },
  });
}

/** An existing file of the build; a symlink counts only when it resolves inside the build. */
async function buildFile(root: string, realRoot: string, path: string) {
  const file = resolve(root, `.${path}`);
  if (!isBelow(root, file) || !(await Bun.file(file).exists())) return undefined;
  return isBelow(realRoot, await realpath(file)) ? file : null;
}

/**
 * Serves the built web app from `webDir` (spec §1: nginx forwards `/` to the app
 * port). A path without a file extension that is no file of the build, such as
 * `/agents/research`, gets `index.html`, so the app's router takes it; a missing
 * file with an extension, a dot entry or a symlink out of the build is 404. Only
 * GET and HEAD outside `/api` and `/ws`; everything else goes on to the routes.
 */
export function serveWebApp(webDir: string): MiddlewareHandler {
  const root = resolve(webDir);
  const realRoot = realpathSync(root);
  const index = join(root, INDEX_FILE);
  const answer = async (c: Context, requestPath: string) => {
    const path = safePath(requestPath);
    if (path === undefined) return c.notFound();
    const file = await buildFile(root, realRoot, path);
    if (file === null) return c.notFound();
    if (file !== undefined) return fileResponse(file);
    return extname(path) === '' ? fileResponse(index) : c.notFound();
  };
  return async (c, next) => {
    const { method, path } = c.req;
    if ((method !== 'GET' && method !== 'HEAD') || ownedByServer(path)) return next();
    return answer(c, path);
  };
}
