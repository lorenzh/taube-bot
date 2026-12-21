import {
  ContainerStatus,
  EnsureResponse,
  HostInfo,
  LAUNCHER_ROUTES,
  StatusResponse,
  type ContainerName,
  type EnsureRequest,
} from '@taube-bot/platform/launcher-contracts';
import { ok } from '@taube-bot/shared/contracts';
import type { LauncherClientResult } from '../error-codes.constants';
import { readJson } from '../http/parse-json';
import { routePath } from '../http/paths';
import type { Transport } from '../http/transport';

export interface ContainerOperations {
  host(): Promise<LauncherClientResult<HostInfo>>;
  /** Every `agent-*` and `login-*` container, running or not; `signal` ends the request. */
  status(options?: {
    readonly signal?: AbortSignal;
  }): Promise<LauncherClientResult<ContainerStatus[]>>;
  /** Creates the container when it is missing or outdated and stopped (spec §3.3). */
  ensure(
    name: ContainerName,
    request: EnsureRequest,
  ): Promise<LauncherClientResult<EnsureResponse>>;
  /** Replaces the container whatever its state. */
  recreate(
    name: ContainerName,
    request: EnsureRequest,
  ): Promise<LauncherClientResult<EnsureResponse>>;
  start(name: ContainerName): Promise<LauncherClientResult<undefined>>;
  stop(name: ContainerName): Promise<LauncherClientResult<undefined>>;
  remove(name: ContainerName): Promise<LauncherClientResult<undefined>>;
}

const done = async (): Promise<LauncherClientResult<undefined>> => ok(undefined);

/** The container lifecycle (spec §8.1): one request each, answered with a typed result. */
export function containerOperations(transport: Transport): ContainerOperations {
  const withName = (
    route: (typeof LAUNCHER_ROUTES)[keyof typeof LAUNCHER_ROUTES],
    name: ContainerName,
  ) => routePath(route, { name });
  return {
    host: () =>
      transport.run({ method: 'GET', path: LAUNCHER_ROUTES.host }, (r) => readJson(r, HostInfo)),
    status: ({ signal } = {}) =>
      transport.run({ method: 'GET', path: LAUNCHER_ROUTES.status, signal }, async (response) => {
        const status = await readJson(response, StatusResponse);
        return status.ok ? ok(status.value.containers) : status;
      }),
    ensure: (name, body) =>
      transport.run({ method: 'POST', path: withName(LAUNCHER_ROUTES.ensure, name), body }, (r) =>
        readJson(r, EnsureResponse),
      ),
    recreate: (name, body) =>
      transport.run({ method: 'POST', path: withName(LAUNCHER_ROUTES.recreate, name), body }, (r) =>
        readJson(r, EnsureResponse),
      ),
    start: (name) =>
      transport.run({ method: 'POST', path: withName(LAUNCHER_ROUTES.start, name) }, done),
    stop: (name) =>
      transport.run({ method: 'POST', path: withName(LAUNCHER_ROUTES.stop, name) }, done),
    remove: (name) =>
      transport.run({ method: 'DELETE', path: withName(LAUNCHER_ROUTES.remove, name) }, done),
  };
}
