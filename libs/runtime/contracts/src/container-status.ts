import { TaubeSessionId } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import {
  CONTAINER_STATES,
  FAILURE_CAUSES,
  QUEUE_ENTRY_KINDS,
  START_PHASES,
  TURN_ABORT_REASONS,
} from './runtime.constants';

export const ContainerState = z.enum(CONTAINER_STATES);
export type ContainerState = z.infer<typeof ContainerState>;

export const StartPhase = z.enum(START_PHASES);
export type StartPhase = z.infer<typeof StartPhase>;

export const FailureCause = z.enum(FAILURE_CAUSES);
export type FailureCause = z.infer<typeof FailureCause>;

export const QueueEntryKind = z.enum(QUEUE_ENTRY_KINDS);
export type QueueEntryKind = z.infer<typeof QueueEntryKind>;

export const TurnAbortReason = z.enum(TURN_ABORT_REASONS);
export type TurnAbortReason = z.infer<typeof TurnAbortReason>;

/** Counts from 0 (the first start); 1 and 2 are the automatic retries (spec §2.2). */
const Attempt = z.int().min(0);

/**
 * Identifies one start of a container. Events of the start script, the setup and the
 * launcher carry it, so a late event of an earlier container (such as its `die` after an
 * idle stop and a quick restart) is not taken for one of the current start.
 */
export const StartId = z.int().min(1);
export type StartId = z.infer<typeof StartId>;

/**
 * What runs beside the main agent's turn and keeps the container from stopping
 * (spec §2.1): sub-agents that run or that Taube queued, and `vault run` calls.
 */
const RunningContainer = {
  startId: StartId,
  subagents: z.array(TaubeSessionId).readonly(),
  vaultRuns: z.int().min(0),
};

/** State of one agent's container as the server keeps and the app shows it (spec §2.1). */
export const ContainerStatus = z.discriminatedUnion('state', [
  z.object({ state: z.literal('stopped') }),
  z.object({
    state: z.literal('starting'),
    phase: StartPhase,
    attempt: Attempt,
    /** `null` while the start waits for a slot; the slot comes with the ID. */
    startId: StartId.nullable(),
  }),
  z.object({ state: z.literal('ready'), ...RunningContainer }),
  z.object({ state: z.literal('working'), ...RunningContainer }),
  z.object({
    state: z.literal('error'),
    cause: FailureCause,
    /** `start`: the start failed (retries apply); `run`: a running container ended (none). */
    during: z.enum(['start', 'run']),
    /** The automatic retry that is scheduled, or `null` when none follows (spec §2.2). */
    nextAttempt: Attempt.nullable(),
  }),
]);
export type ContainerStatus = z.infer<typeof ContainerStatus>;

export type StatusOf<State extends ContainerState> = Extract<ContainerStatus, { state: State }>;
