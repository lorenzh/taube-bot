import type { VaultRunFrame } from '@taube-bot/vault/contracts';

/**
 * Frames from the run to its reader. The run writes whether or not anybody reads, so the
 * audit gets "finished" also when the agent has gone. It holds at most the capped output
 * and one last frame, so it needs no backpressure.
 */
export interface FrameChannel {
  push(frame: VaultRunFrame): void;
  close(): void;
  readonly frames: AsyncIterable<VaultRunFrame>;
}

export function createFrameChannel(): FrameChannel {
  const queued: VaultRunFrame[] = [];
  let closed = false;
  let wake: (() => void) | undefined;
  const notify = () => {
    wake?.();
    wake = undefined;
  };
  async function* frames(): AsyncGenerator<VaultRunFrame> {
    for (;;) {
      const frame = queued.shift();
      if (frame !== undefined) {
        yield frame;
        continue;
      }
      if (closed) return;
      await new Promise<void>((resolve) => (wake = resolve));
    }
  }
  return {
    push(frame) {
      if (closed) return;
      queued.push(frame);
      notify();
    },
    close() {
      closed = true;
      notify();
    },
    frames: frames(),
  };
}
