/**
 * Runs tasks with the same key one after another; tasks with other keys run freely.
 * A task that starts after another sees what that one changed.
 */
export function oneAtATime<Key, Value>(): (key: Key, task: () => Promise<Value>) => Promise<Value> {
  const running = new Map<Key, Promise<Value>>();
  return (key, task) => {
    const previous = running.get(key);
    const next = previous === undefined ? task() : previous.then(task, task);
    running.set(key, next);
    const forget = () => {
      if (running.get(key) === next) running.delete(key);
    };
    next.then(forget, forget);
    return next;
  };
}
