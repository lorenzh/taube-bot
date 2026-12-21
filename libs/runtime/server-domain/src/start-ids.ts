import type { ContainerStatus, StartId } from '@taube-bot/runtime/contracts';

export interface StartIds {
  next(): StartId;
  /** Keeps new IDs above the one of a restored status (spec §2.4). */
  seen(status: ContainerStatus): void;
}

/** Hands out a new ID for every start, so events of an earlier container can be told apart. */
export function createStartIds(): StartIds {
  let last = 0;
  return {
    next: () => ++last,
    seen(status) {
      if ('startId' in status && status.startId !== null) last = Math.max(last, status.startId);
    },
  };
}
