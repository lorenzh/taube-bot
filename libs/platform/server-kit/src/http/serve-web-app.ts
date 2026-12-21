import type { MiddlewareHandler } from 'hono';
import { join, resolve, sep } from 'node:path';

/** Paths the server answers itself; the web app never owns them. */
const SERVER_PREFIXES = ['/api', '/ws'] as const;
const INDEX_FILE = 'index.html';

const ownedByServer = (path: string) =>
  SERVER_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

/** A file below `root` for the request path, or undefined for a path that leaves it. */
function fileBelow(root: string, path: string): string | undefined {
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return undefined;
  }
  const file = resolve(root, `.${decoded}`);
  return file.startsWith(`${root}${sep}`) ? file : undefined;
}

/**
 * Serves the built web app from `root` (spec §1: nginx forwards `/` to the app
 * port). A path that is no file of the build, such as `/agents/research`, gets
 * `index.html`, so the app's router takes it. Only GET and HEAD outside `/api`
 * and `/ws`; everything else goes on to the routes.
 */
export function serveWebApp(webDir: string): MiddlewareHandler {
  const root = resolve(webDir);
  const index = join(root, INDEX_FILE);
  return async (c, next) => {
    const { method, path } = c.req;
    if ((method !== 'GET' && method !== 'HEAD') || ownedByServer(path)) return next();
    const file = fileBelow(root, path);
    const found = file !== undefined && (await Bun.file(file).exists()) ? file : index;
    return new Response(Bun.file(found));
  };
}
