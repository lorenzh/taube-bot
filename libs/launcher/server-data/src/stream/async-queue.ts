/** A queue that one consumer reads with `for await`; the producer pushes and ends it. */
export interface AsyncQueue<Item> extends AsyncIterable<Item> {
  push(item: Item): void;
  /** Ends the iteration once the consumer has read every pushed item. */
  end(): void;
}

export function createAsyncQueue<Item>(): AsyncQueue<Item> {
  const items: Item[] = [];
  let ended = false;
  let wake: (() => void) | undefined;
  const notify = (): void => {
    wake?.();
    wake = undefined;
  };
  async function* iterate(): AsyncGenerator<Item> {
    for (;;) {
      const item = items.shift();
      if (item !== undefined) {
        yield item;
      } else if (ended) {
        return;
      } else {
        await new Promise<void>((resolve) => (wake = resolve));
      }
    }
  }
  return {
    push(item) {
      items.push(item);
      notify();
    },
    end() {
      ended = true;
      notify();
    },
    [Symbol.asyncIterator]: iterate,
  };
}
