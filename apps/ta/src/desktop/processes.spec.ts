import { describe, expect, it } from 'bun:test';
import {
  xfceReady,
  chromiumArgv,
  desktopEnv,
  xfceCommands,
  supervisorLaunch,
  xvncArgv,
} from './processes';

const SETTINGS = { geometry: { width: 1280, height: 800 }, idleMinutes: 10 };
const ROOT_ENV = {
  PATH: '/usr/local/bin:/usr/bin:/bin',
  TZ: 'Europe/Berlin',
  CLAUDE_CODE_OAUTH_TOKEN: 'synthetic-token',
  TAUBE_BOT_EXEC_ID: 'agent-research.00000000-0000-4000-8000-000000000001',
  TAUBE_BOT_AGENT_ID: 'research',
  HOME: '/root',
};

describe('xvncArgv', () => {
  const argv = xvncArgv(SETTINGS.geometry);

  it('listens only on a UNIX socket: no RFB TCP port, no X TCP or abstract socket', () => {
    expect(argv).toEqual(expect.arrayContaining(['-rfbport', '-1']));
    expect(argv).toEqual(
      expect.arrayContaining(['-rfbunixpath', '/run/taube-live/private/xvnc.sock']),
    );
    expect(argv).toEqual(expect.arrayContaining(['-rfbunixmode', '0600']));
    expect(argv).toEqual(expect.arrayContaining(['-nolisten', 'tcp']));
    expect(argv).toEqual(expect.arrayContaining(['-nolisten', 'local']));
    expect(argv).not.toContain('-httpd');
  });

  it('disables every clipboard direction and client resizes', () => {
    for (const flag of [
      '-AcceptCutText=0',
      '-SendCutText=0',
      '-SetPrimary=0',
      '-SendPrimary=0',
      '-AcceptSetDesktopSize=0',
    ]) {
      expect(argv).toContain(flag);
    }
  });

  it('keeps every bridge connected and uses the fixed geometry and X cookie', () => {
    expect(argv).toEqual(expect.arrayContaining(['-AlwaysShared', '-DisconnectClients=0']));
    expect(argv).toEqual(expect.arrayContaining(['-geometry', '1280x800']));
    expect(argv).toEqual(expect.arrayContaining(['-auth', '/run/taube-live/private/Xauthority']));
    expect(argv[1]).toBe(':1');
  });
});

describe('chromiumArgv', () => {
  const argv = chromiumArgv(SETTINGS.geometry);

  it('starts the installed Chrome on the visible XFCE display', () => {
    expect(argv).toContain('/usr/lib/taube-chrome/chrome');
    expect(argv).toContain('--ozone-platform=x11');
    expect(argv.some((arg) => arg.startsWith('--headless'))).toBeFalse();
  });

  it('serves CDP only over the inherited pipe, never on a port', () => {
    expect(argv).toContain('--remote-debugging-pipe');
    expect(argv.some((arg) => arg.startsWith('--remote-debugging-port'))).toBe(false);
    expect(argv.some((arg) => arg.startsWith('--remote-debugging-address'))).toBe(false);
  });

  it('keeps its profile in the desktop home and fills the screen', () => {
    expect(argv).toContain('--user-data-dir=/home/taube-desktop/.config/taube-chromium');
    expect(argv).toContain('--window-size=1280,800');
    expect(argv).toContain('--window-position=0,0');
  });
});

describe('xfceCommands', () => {
  it('starts the XFCE components without compositing or a display manager', () => {
    expect(xfceCommands()).toEqual([
      ['xfsettingsd', '--no-daemon'],
      ['xfwm4', '--compositor=off'],
      ['xfdesktop'],
      ['xfce4-panel'],
    ]);
  });
});

describe('desktopEnv', () => {
  it('carries no credentials, exec IDs or root home from the root environment', () => {
    const env = desktopEnv(ROOT_ENV);
    expect(env).toEqual({
      PATH: '/usr/local/bin:/usr/bin:/bin',
      TZ: 'Europe/Berlin',
      HOME: '/home/taube-desktop',
      USER: 'taube-desktop',
      LOGNAME: 'taube-desktop',
      LANG: 'C.UTF-8',
      GTK_THEME: 'Adwaita:dark',
      DISPLAY: ':1',
      SHELL: '/bin/bash',
      XDG_CURRENT_DESKTOP: 'XFCE',
      XDG_RUNTIME_DIR: '/run/taube-live/private',
      DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/taube-live/private/bus',
      XAUTHORITY: '/run/taube-live/private/Xauthority',
    });
  });
});

describe('supervisorLaunch', () => {
  it('drops to the desktop user with no capabilities and starts the supervisor under the lock', () => {
    const { argv, env } = supervisorLaunch(SETTINGS, { uid: 0, env: ROOT_ENV });
    expect(argv).toContain('--landlock-access=fs');
    expect(argv.some((arg) => /:(?:\/root|\/run\/taube-bot|\/workspace|\/agents)$/.test(arg))).toBe(
      false,
    );
    expect(argv.filter((arg) => !arg.startsWith('--landlock-'))).toEqual([
      'setpriv',
      '--reuid=taube-desktop',
      '--regid=taube-desktop',
      '--init-groups',
      '--inh-caps=-all',
      '--ambient-caps=-all',
      '--no-new-privs',
      '--',
      'flock',
      '--nonblock',
      '--no-fork',
      '--conflict-exit-code',
      '75',
      '/run/taube-live/supervisor.lock',
      '/usr/local/bin/taube-live',
      'supervise',
      '1280x800',
      '10',
    ]);
    expect(Object.keys(env)).not.toContain('CLAUDE_CODE_OAUTH_TOKEN');
    expect(Object.keys(env)).not.toContain('TAUBE_BOT_EXEC_ID');
  });

  it('also applies Landlock when already running as the desktop user', () => {
    const { argv } = supervisorLaunch(SETTINGS, { uid: 1500, env: ROOT_ENV, desktopUid: 1500 });
    expect(argv[0]).toBe('setpriv');
    expect(argv).toContain('--landlock-access=fs');
  });

  it('refuses any other user, so the GUI never runs as a stranger or root by accident', () => {
    expect(() =>
      supervisorLaunch(SETTINGS, { uid: 1000, env: ROOT_ENV, desktopUid: 1500 }),
    ).toThrow('desktop.wrong-user');
  });
});

it('waits for the desktop and panel to reach their final geometry', () => {
  const ready = (tree: string) => xfceReady(tree, SETTINGS.geometry);
  const desktop = '"Desktop": ("xfdesktop" "Xfdesktop")  1280x800+0+0  +0+0';
  const panel = '"xfce4-panel": ("xfce4-panel" "Xfce4-panel")  1280x57+0+0  +0+743';
  expect(ready(desktop + '\n' + panel)).toBe(true);
  expect(ready(desktop.replace('1280x800', '200x200') + '\n' + panel)).toBe(false);
  expect(ready(desktop + '\n' + panel.replace('+743', '+0'))).toBe(false);
  expect(ready(desktop + '\n' + panel.replace('1280x57', '10x10'))).toBe(false);
});
