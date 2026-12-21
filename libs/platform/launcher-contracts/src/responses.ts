import * as z from 'zod';
import { ContainerName } from './container-name';
import { ExecId } from './exec-id';
import { Role } from './requests';

export const ENSURE_ACTIONS = ['created', 'recreated', 'unchanged'] as const;

export const EnsureResponse = z.strictObject({
  action: z.enum(ENSURE_ACTIONS),
  containerId: z.string(),
});
export type EnsureResponse = z.infer<typeof EnsureResponse>;

/** Docker's container states. */
export const CONTAINER_STATES = [
  'created',
  'running',
  'paused',
  'restarting',
  'removing',
  'exited',
  'dead',
] as const;

export const ContainerStatus = z.strictObject({
  name: ContainerName,
  role: Role,
  state: z.enum(CONTAINER_STATES),
  containerId: z.string(),
  /** Memory limit the container was created with; equals its swap limit (spec §8.4). */
  memoryBytes: z.number().int(),
});
export type ContainerStatus = z.infer<typeof ContainerStatus>;

/** `status`: every `agent-*` and `login-*` container, running or not. */
export const StatusResponse = z.strictObject({ containers: z.array(ContainerStatus) });
export type StatusResponse = z.infer<typeof StatusResponse>;

/** `host`: Docker's `MemTotal` and the agent budget derived from it (spec §8.4). */
export const HostInfo = z.strictObject({
  memTotalBytes: z.number().int(),
  /** `MemTotal` minus 2 GiB for system, nginx, server, launcher and a buffer. */
  agentBudgetBytes: z.number().int(),
  cpus: z.number().int(),
});
export type HostInfo = z.infer<typeof HostInfo>;

/**
 * One line of the NDJSON stream that `exec` answers with: first `started` with
 * the exec ID for `input` and `kill`, then output, last `exit` or `error`.
 */
export const ExecFrame = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('started'), execId: ExecId }),
  z.strictObject({
    type: z.literal('output'),
    stream: z.enum(['stdout', 'stderr']),
    data: z.string(),
  }),
  z.strictObject({ type: z.literal('exit'), exitCode: z.number().int() }),
  z.strictObject({
    type: z.literal('error'),
    code: z.enum(['launcher.docker-failed', 'launcher.exec-output-overflow']),
  }),
]);
export type ExecFrame = z.infer<typeof ExecFrame>;

export const LAUNCHER_EVENT_TYPES = ['create', 'start', 'die', 'oom'] as const;

/** One line of the NDJSON event stream (spec §2.2). */
export const LauncherEvent = z.strictObject({
  type: z.enum(LAUNCHER_EVENT_TYPES),
  name: ContainerName,
  role: Role,
  /** UTC, ISO 8601. */
  time: z.iso.datetime(),
  /** Only for `die`. */
  exitCode: z.number().int().optional(),
});
export type LauncherEvent = z.infer<typeof LauncherEvent>;
