import type { ExecClientFrame } from '@taube-bot/platform/launcher-client';

/** Frames of one process in the order they arrive; reading ends with `end()` or an abort. */
export interface FrameQueue {
  push(frame: ExecClientFrame): void;
  end(): void;
  readonly frames: AsyncGenerator<ExecClientFrame>;
}

export function frameQueue(signal: AbortSignal | undefined): FrameQueue {
  const buffered: ExecClientFrame[] = [];
  let ended = false;
  let wake: (() => void) | undefined;
  const notify = () => {
    wake?.();
    wake = undefined;
  };
  const end = () => {
    ended = true;
    notify();
  };
  // Like the launcher client: an aborted reader gets no last frame, the process runs on.
  signal?.addEventListener('abort', end, { once: true });
  async function* frames(): AsyncGenerator<ExecClientFrame> {
    for (;;) {
      if (signal?.aborted === true) return;
      const next = buffered.shift();
      if (next !== undefined) yield next;
      else if (ended) return;
      else await new Promise<void>((resolve) => (wake = resolve));
    }
  }
  return {
    push(frame) {
      buffered.push(frame);
      notify();
    },
    end,
    frames: frames(),
  };
}
