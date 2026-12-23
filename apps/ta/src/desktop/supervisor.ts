import { computerDriver, startComputerServer } from './computer-server';
import { readPolicy } from './policy';
import type { ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, openSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import type { DesktopSettings } from './args';
import { startBrowser, type BrowserProcess } from './browser-process';
import { createCdpRelay, type CdpRelay } from './cdp-relay';
import { startCdpServer, type CdpServer } from './cdp-server';
import { spawnChild, stopChild, waitForPath } from './children';
import {
  CDP_SOCKET,
  COMPUTER_SOCKET,
  DISPLAY_NUMBER,
  DESKTOP_HOME,
  PRIVATE_DIR,
  SUPERVISOR_LOG,
  VNC_SOCKET,
  XAUTHORITY,
  XVNC_SOCKET,
} from './desktop.constants';
import { createIdleTimer } from './idle';
import { desktopEnv, xfceCommands, xfceReady, xvncArgv } from './processes';
import { startVncHub, type VncHub } from './vnc-hub';
import { xauthorityFile } from './xauth';

// `taube-live supervise`: runs as the desktop user, under the flock of supervisor.lock.
// Owns Xvnc, XFCE and Chromium, serves vnc.sock and cdp.sock, and ends everything
// after the idle time without connections, on SIGTERM or when Xvnc ends.

const XVNC_START_MS = 15_000;
const IDLE_CHECK_MS = 1000;
const BROWSER_RESTARTS = { max: 3, windowMs: 60_000 } as const;

interface State {
  readonly settings: DesktopSettings;
  readonly policy: ReturnType<typeof readPolicy>;
  readonly env: Record<string, string>;
  readonly log: number;
  readonly children: ChildProcess[];
  readonly restarts: number[];
  relay: CdpRelay;
  browser?: BrowserProcess;
  cdp?: CdpServer;
  computer?: Awaited<ReturnType<typeof startComputerServer>>;
  vnc?: VncHub;
  control: boolean;
  stopping: boolean;
  finish(code: number, why: string): void;
}

const note = (log: number, text: string) =>
  void writeSync(log, `${new Date().toISOString()} ${text}\n`);

function prepare(): void {
  for (const path of [VNC_SOCKET, CDP_SOCKET, COMPUTER_SOCKET, XVNC_SOCKET])
    rmSync(path, { force: true });
  rmSync(`/tmp/.X${DISPLAY_NUMBER}-lock`, { force: true });
  rmSync(`/tmp/.X11-unix/X${DISPLAY_NUMBER}`, { force: true });
  rmSync(PRIVATE_DIR + '/bus', { force: true });
  mkdirSync(PRIVATE_DIR, { recursive: true, mode: 0o700 });
  writeFileSync(XAUTHORITY, xauthorityFile(String(DISPLAY_NUMBER), randomBytes(16)), {
    mode: 0o600,
  });
}

function newRelay(state: State): CdpRelay {
  const relay = createCdpRelay({
    toBrowser: (frame) => state.browser?.send(frame),
    viewers: () => state.vnc?.connections().viewers ?? 0,
  });
  relay.setControl(state.control);
  return relay;
}

function launchBrowser(state: State): void {
  const browser = startBrowser(state.settings.geometry, state.env, state.log, (frame) =>
    state.relay.fromBrowser(frame),
  );
  state.browser = browser;
  state.children.push(browser.child);
  browser.child.once('exit', (code, signal) => restartBrowser(state, `${code ?? signal}`));
}

function restartBrowser(state: State, how: string): void {
  if (state.stopping) return;
  const now = Date.now();
  state.restarts.push(now);
  const recent = state.restarts.filter((at) => now - at < BROWSER_RESTARTS.windowMs);
  if (recent.length > BROWSER_RESTARTS.max)
    return state.finish(1, `chromium keeps ending (${how})`);
  note(state.log, `chromium ended (${how}), restarting`);
  state.cdp?.dropClients();
  state.relay = newRelay(state);
  launchBrowser(state);
}

async function startX(state: State): Promise<boolean> {
  const stdio = ['ignore', state.log, state.log] as const;
  const xvnc = spawnChild(xvncArgv(state.settings.geometry), state.env, [...stdio]);
  xvnc.once('exit', (code) => state.finish(1, `Xvnc ended (${code})`));
  state.children.push(xvnc);
  if (!(await waitForPath(XVNC_SOCKET, XVNC_START_MS))) return false;
  if (!(await displayReady(state))) return false;
  return startXfce(state);
}

function component(state: State, argv: string[]) {
  const process = spawnChild(argv, state.env, ['ignore', state.log, state.log]);
  process.once('exit', (code) => state.finish(1, argv[0] + ' exited (' + code + ')'));
  state.children.push(process);
}

async function startXfce(state: State) {
  component(state, [
    'dbus-daemon',
    '--session',
    '--nofork',
    '--nopidfile',
    '--address=unix:path=' + PRIVATE_DIR + '/bus',
  ]);
  if (!(await waitForPath(PRIVATE_DIR + '/bus', 3000))) return false;
  for (const command of xfceCommands()) component(state, command);
  let positioned = false;
  for (let tries = 0; tries < 70 && !state.stopping; tries++) {
    const check = Bun.spawn(['xwininfo', '-root', '-tree'], {
      env: state.env,
      stdout: 'pipe',
      stderr: 'ignore',
      timeout: 1000,
    });
    const tree = await new Response(check.stdout).text();
    const ready = (await check.exited) === 0 && xfceReady(tree, state.settings.geometry);
    if (ready && positioned) return true;
    positioned = ready;
    await Bun.sleep(100);
  }
  return false;
}

// The RFB socket may exist before X accepts authenticated display connections.
async function displayReady(state: State) {
  for (let tries = 0; tries < 50 && !state.stopping; tries++) {
    const probe = Bun.spawn(['xdpyinfo'], {
      env: state.env,
      stdout: 'ignore',
      stderr: 'ignore',
      timeout: 1000,
    });
    if ((await probe.exited) === 0) return true;
    await Bun.sleep(100);
  }
  return false;
}

async function serve(state: State): Promise<void> {
  state.cdp = await startCdpServer(CDP_SOCKET, () => state.relay);
  if (state.policy.computer) {
    state.computer = await startComputerServer(
      COMPUTER_SOCKET,
      () => {
        const policy = readPolicy();
        return !state.stopping && policy.desktop && policy.computer;
      },
      computerDriver(state.env),
    );
  }
  state.vnc = await startVncHub({
    path: VNC_SOCKET,
    upstream: XVNC_SOCKET,
    beforeControl: () => state.computer?.drain(),
    onControl: (held) => {
      state.control = held;
      state.computer?.setControl(held);
      note(state.log, held ? 'manual control started' : 'manual control released');
      state.relay.setControl(held);
    },
  });
}

function watchIdle(state: State): ReturnType<typeof setInterval> {
  const idle = createIdleTimer({ idleMs: state.settings.idleMinutes * 60_000, now: Date.now });
  return setInterval(() => {
    if (JSON.stringify(readPolicy()) !== JSON.stringify(state.policy))
      return state.finish(0, 'settings changed');
    const { viewers, controllers } = state.vnc?.connections() ?? { viewers: 0, controllers: 0 };
    if (
      idle.expired(
        viewers + controllers + state.relay.clients() + (state.computer?.activity() ?? 0),
      )
    )
      state.finish(0, 'idle');
  }, IDLE_CHECK_MS);
}

async function shutdown(state: State): Promise<void> {
  state.computer?.close();
  state.cdp?.close();
  state.vnc?.close();
  await Promise.all(state.children.map(stopChild));
  for (const path of [VNC_SOCKET, CDP_SOCKET, COMPUTER_SOCKET, XVNC_SOCKET])
    rmSync(path, { force: true });
}

async function start(state: State): Promise<boolean> {
  if (!state.policy.desktop) return false;
  process.chdir(DESKTOP_HOME);
  prepare();
  if (!(await startX(state))) return false;
  if (state.policy.browser) launchBrowser(state);
  await serve(state);
  return true;
}

export async function supervise(settings: DesktopSettings): Promise<number> {
  const log = openSync(SUPERVISOR_LOG, 'w', 0o600);
  let finish: (code: number) => void = () => undefined;
  const ended = new Promise<number>((resolve) => (finish = resolve));
  const state: State = {
    settings,
    policy: readPolicy(),
    env: desktopEnv(process.env),
    log,
    children: [],
    restarts: [],
    control: false,
    stopping: false,
    relay: createCdpRelay({ toBrowser: () => undefined, viewers: () => 0 }),
    finish(code, why) {
      if (state.stopping) return;
      state.stopping = true;
      note(log, `stopping: ${why}`);
      finish(code);
    },
  };
  state.relay = newRelay(state);
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) {
    process.on(signal, () => state.finish(0, signal));
  }
  if (!(await start(state))) state.finish(1, 'display startup failed');
  else note(log, 'desktop ready');
  const timer = watchIdle(state);
  const code = await ended;
  clearInterval(timer);
  await shutdown(state);
  return code;
}
