import type { ContainerEvent, ContainerStatus } from '@taube-bot/runtime/contracts';
import { assertNever } from '@taube-bot/shared/util';
import { fromReady } from './from-ready';
import { fromError, fromStopped } from './from-stopped-or-error';
import { fromStarting } from './from-starting';
import { fromWorking } from './from-working';
import type { Transition } from './transition-result';

/**
 * The container state machine of spec §2.1 as a pure function: the next status and the
 * effects to carry out. It reads no clock; timers and slots belong to the supervisor.
 */
export function transition(status: ContainerStatus, event: ContainerEvent): Transition {
  switch (status.state) {
    case 'stopped':
      return fromStopped(status, event);
    case 'starting':
      return fromStarting(status, event);
    case 'ready':
      return fromReady(status, event);
    case 'working':
      return fromWorking(status, event);
    case 'error':
      return fromError(status, event);
    default:
      return assertNever(status);
  }
}
