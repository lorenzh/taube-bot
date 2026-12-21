import { readdir, readFile } from 'node:fs/promises';

/** A variable in a process's environment; children inherit it, detached ones included. */
export interface Marker {
  readonly name: string;
  readonly value: string;
}

async function environOf(pid: string): Promise<string[]> {
  try {
    return (await readFile(`/proc/${pid}/environ`, 'utf8')).split('\0');
  } catch {
    // The process ended, or belongs to someone this user may not read.
    return [];
  }
}

/**
 * The processes whose environment carries `marker`, read from `/proc` like the launcher's
 * kill script does in a container (Linux only).
 */
export async function markedProcesses({ name, value }: Marker): Promise<number[]> {
  const entry = `${name}=${value}`;
  const pids = (await readdir('/proc')).filter((name) => /^\d+$/.test(name));
  const environs = await Promise.all(pids.map(async (pid) => ({ pid, env: await environOf(pid) })));
  return environs.filter(({ env }) => env.includes(entry)).map(({ pid }) => Number(pid));
}

/** Sends `signal` to every marked process; one that has ended meanwhile is skipped. */
export async function signalMarked(marker: Marker, signal: NodeJS.Signals): Promise<number[]> {
  const pids = await markedProcesses(marker);
  for (const pid of pids) {
    try {
      process.kill(pid, signal);
    } catch {
      // Ended between the scan and the signal.
    }
  }
  return pids;
}
