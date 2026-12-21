import type { ContainerEffect, ContainerStatus } from '@taube-bot/runtime/contracts';

/** Next status of a container and the work the change asks for, in order. */
export interface Transition {
  readonly status: ContainerStatus;
  readonly effects: readonly ContainerEffect[];
}

export const RESET_IDLE = { type: 'resetIdle' } as const;
export const REQUEST_SLOT = { type: 'requestSlot' } as const;
export const STOP_CONTAINER = { type: 'stopContainer' } as const;
export const RUN_NEXT_TURN = { type: 'runNextTurn' } as const;
export const DISCARD_ENTRY = { type: 'discardEntry' } as const;

/**
 * An event that does not apply in this state, such as the exit event of a container the
 * server stopped itself, changes nothing.
 */
export function unchanged(status: ContainerStatus): Transition {
  return { status, effects: [] };
}

/** Effects that start a turn when an entry waits, else none. */
export function nextTurnIf(waiting: boolean): ContainerEffect[] {
  return waiting ? [RUN_NEXT_TURN] : [];
}
