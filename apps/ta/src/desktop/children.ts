import { spawn, type ChildProcess, type StdioOptions } from 'node:child_process';
import { existsSync } from 'node:fs';
import { withParentDeath } from './processes';

const KILL_GRACE_MS = 3000;

/** A desktop process with its output in the supervisor log; dies with the supervisor. */
export function spawnChild(
  argv: readonly string[],
  env: Record<string, string>,
  stdio: StdioOptions,
): ChildProcess {
  const [command = '', ...args] = withParentDeath(argv);
  return spawn(command, args, { env, stdio });
}

export async function waitForPath(path: string, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(path)) return true;
    await Bun.sleep(100);
  }
  return existsSync(path);
}

export function exited(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => child.once('exit', () => resolve()));
}

/** SIGTERM, then SIGKILL after a grace period. */
export async function stopChild(child: ChildProcess): Promise<void> {
  const done = exited(child);
  child.kill('SIGTERM');
  const timer = setTimeout(() => child.kill('SIGKILL'), KILL_GRACE_MS);
  await done;
  clearTimeout(timer);
}
