import type { ContainerStatus, StartId } from '@taube-bot/runtime/contracts';

export interface StartIds {
  next(): StartId;
  /** Keeps new IDs above the one of a restored status (spec §2.4). */
  seen(status: ContainerStatus): void;
  /** Keeps new IDs above a start ID stored after its container stopped. */
  seenId(startId: StartId): void;
}

/** Hands out a new ID for every start, so events of an earlier container can be told apart. */
export function createStartIds(): StartIds {
  let last = 0;
  const seenId = (startId: StartId) => void (last = Math.max(last, startId));
  return {
    next: () => ++last,
    seenId,
    seen(status) {
      if ('startId' in status && status.startId !== null) seenId(status.startId);
    },
  };
}
