import type { Clock } from '@taube-bot/platform/server-kit';
import { RUNTIME_ERROR } from '@taube-bot/runtime/contracts';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';

export type LockTimeout = typeof RUNTIME_ERROR.lockTimeout;

export interface RunOptions {
  /** How long to wait for the lock; the task does not run when the wait times out. */
  readonly waitTimeoutMs?: number;
}

export interface AgentMutex {
  /**
   * Runs `task` once every earlier task of the same agent has settled (spec §2.3: create,
   * start, stop and recreate of a container run under one mutex per agent).
   *
   * Not reentrant: a task that calls `run` for its own agent and awaits it waits for itself
   * forever. A task that never settles blocks every later task of the agent; callers that
   * must not hang pass `waitTimeoutMs`, and tasks should bound their own calls.
   */
  run<Value>(
    agentId: AgentId,
    task: () => Promise<Value>,
    options?: RunOptions,
  ): Promise<Result<Value, LockTimeout>>;
}

/** Resolves when the wait is over: `true` once the lock is free, `false` on timeout. */
function waitForLock(clock: Clock, previous: Promise<void>, timeoutMs?: number) {
  if (timeoutMs === undefined) return previous.then(() => true);
  return new Promise<boolean>((resolve) => {
    const timer = clock.setTimer(() => resolve(false), timeoutMs);
    void previous.then(() => {
      timer.cancel();
      resolve(true);
    });
  });
}

/** A promise that settles when `release` is called. */
function released() {
  let release: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => (release = resolve));
  return { promise, release: () => release() };
}

export function createAgentMutex(clock: Clock): AgentMutex {
  const tails = new Map<AgentId, Promise<void>>();

  return {
    async run(agentId, task, options = {}) {
      const previous = tails.get(agentId) ?? Promise.resolve();
      const done = released();
      const tail = previous.then(() => done.promise);
      tails.set(agentId, tail);
      void tail.then(() => {
        if (tails.get(agentId) === tail) tails.delete(agentId);
      });

      // A waiter that timed out still holds its place and releases it at once.
      const acquired = await waitForLock(clock, previous, options.waitTimeoutMs);
      if (!acquired) {
        void previous.then(done.release);
        return err(RUNTIME_ERROR.lockTimeout);
      }
      try {
        return ok(await task());
      } finally {
        done.release();
      }
    },
  };
}
