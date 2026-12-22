import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import type { DesktopSettings } from './args';
import {
  CDP_SOCKET,
  DESKTOP_USER,
  LOCK_HELD_EXIT,
  SUPERVISOR_LOG,
  VNC_SOCKET,
} from './desktop.constants';
import { supervisorLaunch, type Identity } from './processes';

// Starts the desktop on demand: the first bridge or browser tool that finds no supervisor
// starts one as the desktop user, detached and with a clean environment, so killing
// the exec that started it leaves the desktop to its idle timer.

const START_TIMEOUT_MS = 30_000;
const POLL_MS = 100;

export interface EnsureDeps {
  identity(): Identity;
  probe(path: string): Promise<boolean>;
  /** The error text when root cannot switch to the desktop user, else `undefined`. */
  checkUserSwitch(): Promise<string | undefined>;
  spawn(argv: readonly string[], env: Record<string, string>): { exited: Promise<number> };
  sleep(ms: number): Promise<void>;
  readonly timeoutMs?: number;
}

const running = async (deps: EnsureDeps) =>
  (await deps.probe(VNC_SOCKET)) && (await deps.probe(CDP_SOCKET));

async function launch(settings: DesktopSettings, deps: EnsureDeps) {
  const identity = deps.identity();
  const command = supervisorLaunch(settings, identity);
  if (identity.uid === 0) {
    const refused = await deps.checkUserSwitch();
    if (refused !== undefined) throw new Error(`desktop.user-switch-failed: ${refused}`);
  }
  let exitCode: number | undefined;
  void deps.spawn(command.argv, command.env).exited.then((code) => (exitCode = code));
  return () => exitCode;
}

export async function ensureDesktop(settings: DesktopSettings, deps: EnsureDeps): Promise<void> {
  if (await running(deps)) return;
  const exitCode = await launch(settings, deps);
  const deadline = Date.now() + (deps.timeoutMs ?? START_TIMEOUT_MS);
  while (Date.now() < deadline) {
    if (await running(deps)) return;
    const code = exitCode();
    if (code !== undefined && code !== LOCK_HELD_EXIT) {
      throw new Error(
        `desktop.start-failed: supervisor exited with ${code}, see ${SUPERVISOR_LOG}`,
      );
    }
    await deps.sleep(POLL_MS);
  }
  throw new Error('desktop.start-timeout');
}

export function parseUid(passwd: string, user: string): number | undefined {
  const entry = passwd.split('\n').find((line) => line.startsWith(`${user}:`));
  const uid = Number(entry?.split(':')[2]);
  return entry && Number.isInteger(uid) ? uid : undefined;
}

export function probe(path: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection(path);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

async function checkUserSwitch(): Promise<string | undefined> {
  const user = [`--reuid=${DESKTOP_USER}`, `--regid=${DESKTOP_USER}`, '--init-groups'];
  const child = Bun.spawn(['setpriv', ...user, '--', 'true'], { stdout: 'ignore', stderr: 'pipe' });
  const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
  return code === 0 ? undefined : stderr.trim() || `exit ${code}`;
}

function spawnDetached(argv: readonly string[], env: Record<string, string>) {
  const [command = '', ...args] = argv;
  const child = spawn(command, args, { env, detached: true, stdio: 'ignore' });
  const exited = new Promise<number>((resolve) => {
    child.once('exit', (code) => resolve(code ?? 1));
    child.once('error', () => resolve(127));
  });
  child.unref();
  return { exited };
}

function readDesktopUid(): number | undefined {
  try {
    return parseUid(readFileSync('/etc/passwd', 'utf8'), DESKTOP_USER);
  } catch {
    return undefined;
  }
}

export const processEnsureDeps: EnsureDeps = {
  identity: () => ({
    uid: process.getuid?.() ?? -1,
    env: process.env,
    desktopUid: readDesktopUid(),
  }),
  probe,
  checkUserSwitch,
  spawn: spawnDetached,
  sleep: (ms) => Bun.sleep(ms),
};
