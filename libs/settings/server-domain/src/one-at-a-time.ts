/**
 * Runs the given tasks one after another in the order they were added. A failed task does
 * not stop the ones behind it; its error goes to its own caller.
 */
export function createSerialRunner() {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    run<Value>(task: () => Promise<Value>): Promise<Value> {
      const result = tail.then(task);
      tail = result.catch(() => undefined);
      return result;
    },
  };
}
