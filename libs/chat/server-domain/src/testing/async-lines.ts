/** A stream of items a test pushes; it ends on `end()` or when the signal aborts. */
export interface PushStream<Item> {
  push(item: Item): void;
  end(): void;
  readonly items: AsyncIterable<Item>;
}

export function pushStream<Item>(signal?: AbortSignal): PushStream<Item> {
  const buffered: Item[] = [];
  let ended = false;
  let wake: (() => void) | undefined;
  const notify = () => {
    wake?.();
    wake = undefined;
  };
  signal?.addEventListener('abort', () => {
    ended = true;
    notify();
  });
  async function* items(): AsyncGenerator<Item> {
    for (;;) {
      const next = buffered.shift();
      if (next !== undefined) {
        yield next;
        continue;
      }
      if (ended) return;
      await new Promise<void>((resolve) => (wake = resolve));
    }
  }
  return {
    push(item) {
      buffered.push(item);
      notify();
    },
    end() {
      ended = true;
      notify();
    },
    items: items(),
  };
}
