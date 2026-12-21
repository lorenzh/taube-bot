import type { Clock } from '@taube-bot/platform/server-kit';
import { ok } from '@taube-bot/shared/contracts';
import type * as z from 'zod';
import {
  DockerContainer,
  DockerContainerSummary,
  DockerCreated,
  DockerExec,
  DockerImage,
  DockerInfo,
  type ContainerCreateBody,
  type DockerEvent,
  type ExecCreateBody,
} from './docker-types';
import { dockerEvents } from './events/docker-events';
import { startExec, type ExecStream } from './exec/hijack';
import { createDockerHttp, type DockerResult } from './http/docker-http';

/** Seconds Docker waits after SIGTERM before it kills a stopping container. */
const STOP_TIMEOUT_SECONDS = 10;

const ContainerList = DockerContainerSummary.array();
const MIB = 1024 * 1024;
const DEFAULT_HEAD_TIMEOUT_MS = 10_000;
/** Output held for a slow reader; a turn's deltas stay far below it. */
const DEFAULT_MAX_BUFFERED_BYTES = 8 * MIB;

export interface DockerEngineOptions {
  /** Usually `/var/run/docker.sock`. */
  readonly socketPath: string;
  readonly clock: Clock;
  /** How long Docker may take to answer an exec start; default 10 s. */
  readonly headTimeoutMs?: number;
  /** Output bytes held per exec for a slow reader before it is dropped; default 8 MiB. */
  readonly maxBufferedBytes?: number;
}

/**
 * The Docker Engine calls the launcher needs, and no others: no image pull, no
 * network or volume changes. Container references are names or IDs.
 */
export interface DockerEngine {
  info(): Promise<DockerResult<DockerInfo>>;
  /** ID of a local image; `not-found` when it is not built. */
  imageId(image: string): Promise<DockerResult<string>>;
  inspectContainer(name: string): Promise<DockerResult<DockerContainer>>;
  /** Containers, running or not, that carry `label`. */
  listContainers(label: string): Promise<DockerResult<DockerContainerSummary[]>>;
  createContainer(name: string, body: ContainerCreateBody): Promise<DockerResult<string>>;
  startContainer(name: string): Promise<DockerResult<undefined>>;
  stopContainer(name: string): Promise<DockerResult<undefined>>;
  /** Stops a running container first. */
  removeContainer(name: string): Promise<DockerResult<undefined>>;
  createExec(name: string, body: ExecCreateBody): Promise<DockerResult<string>>;
  startExec(execId: string, tty: boolean): Promise<DockerResult<ExecStream>>;
  inspectExec(execId: string): Promise<DockerResult<DockerExec>>;
  events(
    filters: Readonly<Record<string, readonly string[]>>,
    signal: AbortSignal,
  ): AsyncIterable<DockerEvent>;
}

const idOf = (result: DockerResult<z.output<typeof DockerCreated>>): DockerResult<string> =>
  result.ok ? ok(result.value.Id) : result;

const name = encodeURIComponent;

/** Docker Engine API over its unix socket. */
export function createDockerEngine(options: DockerEngineOptions): DockerEngine {
  const { socketPath, clock } = options;
  const http = createDockerHttp(socketPath);
  const limits = {
    headTimeoutMs: options.headTimeoutMs ?? DEFAULT_HEAD_TIMEOUT_MS,
    maxBufferedBytes: options.maxBufferedBytes ?? DEFAULT_MAX_BUFFERED_BYTES,
  };
  return {
    info: () => http.json('GET', '/info', DockerInfo),
    // Image names hold a slash (`taube-bot/agent:current`); Docker expects it unencoded.
    imageId: async (image) => idOf(await http.json('GET', `/images/${image}/json`, DockerImage)),
    inspectContainer: (container) =>
      http.json('GET', `/containers/${name(container)}/json`, DockerContainer),
    listContainers: (label) =>
      http.json(
        'GET',
        `/containers/json?all=true&filters=${name(JSON.stringify({ label: [label] }))}`,
        ContainerList,
      ),
    createContainer: async (container, body) =>
      idOf(
        await http.json('POST', `/containers/create?name=${name(container)}`, DockerCreated, body),
      ),
    startContainer: (container) => http.send('POST', `/containers/${name(container)}/start`),
    stopContainer: (container) =>
      http.send('POST', `/containers/${name(container)}/stop?t=${STOP_TIMEOUT_SECONDS}`),
    removeContainer: (container) =>
      http.send('DELETE', `/containers/${name(container)}?force=true`),
    createExec: async (container, body) =>
      idOf(await http.json('POST', `/containers/${name(container)}/exec`, DockerCreated, body)),
    startExec: (execId, tty) => startExec({ socketPath, execId, tty, clock, ...limits }),
    inspectExec: (execId) => http.json('GET', `/exec/${name(execId)}/json`, DockerExec),
    events: (filters, signal) => dockerEvents(http, filters, signal),
  };
}
