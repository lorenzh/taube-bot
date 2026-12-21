/** A queue that one consumer reads with `for await`; the producer pushes and ends it. */
export interface AsyncQueue<Item> extends AsyncIterable<Item> {
  push(item: Item): void;
  /** Ends the iteration once the consumer has read every pushed item. */
  end(): void;
}

/** A high-water mark: a push past `maxSize` ends the queue instead of growing it. */
export interface QueueBound<Item> {
  readonly maxSize: number;
  readonly sizeOf: (item: Item) => number;
  /** Runs once, when a push would pass `maxSize`; that item is dropped. */
  readonly onOverflow: () => void;
}

interface QueueState<Item> {
  readonly items: Item[];
  size: number;
  ended: boolean;
  wake: (() => void) | undefined;
}

function wakeConsumer(state: QueueState<unknown>): void {
  state.wake?.();
  state.wake = undefined;
}

async function* drain<Item>(
  state: QueueState<Item>,
  sizeOf: (item: Item) => number,
): AsyncGenerator<Item> {
  for (;;) {
    const item = state.items.shift();
    if (item !== undefined) {
      state.size -= sizeOf(item);
      yield item;
    } else if (state.ended) {
      return;
    } else {
      await new Promise<void>((resolve) => (state.wake = resolve));
    }
  }
}

export function createAsyncQueue<Item>(bound?: QueueBound<Item>): AsyncQueue<Item> {
  const state: QueueState<Item> = { items: [], size: 0, ended: false, wake: undefined };
  const sizeOf = bound?.sizeOf ?? (() => 0);
  const end = (): void => {
    state.ended = true;
    wakeConsumer(state);
  };
  return {
    push(item) {
      if (state.ended) return;
      if (bound !== undefined && state.size + sizeOf(item) > bound.maxSize) {
        end();
        bound.onOverflow();
        return;
      }
      state.size += sizeOf(item);
      state.items.push(item);
      wakeConsumer(state);
    },
    end,
    [Symbol.asyncIterator]: () => drain(state, sizeOf),
  };
}
