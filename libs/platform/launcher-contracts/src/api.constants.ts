/** Port of the launcher API in the network `control` (spec §1). */
export const LAUNCHER_PORT = 9000;

/** Header with the shared secret `launcher.secret`: `Authorization: Bearer <secret>`. */
export const LAUNCHER_AUTH_HEADER = 'Authorization';
export const LAUNCHER_AUTH_SCHEME = 'Bearer';

/** Content type of the streamed answers of `exec` and `events`: one JSON object per line. */
export const NDJSON_CONTENT_TYPE = 'application/x-ndjson';

/**
 * Routes of the launcher API. `:name` is a container name (`agent-<id>` or
 * `login-<backend>`), `:execId` the ID from the `started` frame of an exec.
 */
export const LAUNCHER_ROUTES = {
  host: '/host',
  status: '/containers',
  events: '/events',
  ensure: '/containers/:name/ensure',
  recreate: '/containers/:name/recreate',
  start: '/containers/:name/start',
  stop: '/containers/:name/stop',
  remove: '/containers/:name',
  exec: '/containers/:name/exec',
  input: '/execs/:execId/input',
  kill: '/execs/:execId/kill',
} as const;
