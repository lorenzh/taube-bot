import type { DesktopSettings, Geometry } from './args';
import {
  DESKTOP_HOME,
  DESKTOP_USER,
  DISPLAY,
  LOCK_HELD_EXIT,
  RUN_DIR,
  PRIVATE_DIR,
  SUPERVISOR_LOCK,
  TAUBE_LIVE,
  XAUTHORITY,
  XVNC_SOCKET,
} from './desktop.constants';

const size = ({ width, height }: Geometry) => `${width}x${height}`;

/**
 * Xvnc of TigerVNC: RFB only on a private UNIX socket (no TCP port, no web server), X only
 * on its UNIX socket with a cookie, no clipboard in either direction, fixed geometry.
 * Security type None is safe here: only the supervisor reaches the socket.
 */
export function xvncArgv(geometry: Geometry): string[] {
  return [
    'Xvnc',
    DISPLAY,
    ...['-geometry', size(geometry), '-depth', '24'],
    ...['-rfbport', '-1', '-rfbunixpath', XVNC_SOCKET, '-rfbunixmode', '0600'],
    ...['-nolisten', 'tcp', '-nolisten', 'local', '-auth', XAUTHORITY],
    ...['-SecurityTypes', 'None', '-AlwaysShared', '-DisconnectClients=0', '-NeverShared=0'],
    ...['-AcceptCutText=0', '-SendCutText=0', '-SetPrimary=0', '-SendPrimary=0'],
    ...['-AcceptSetDesktopSize=0', '-MaxCutText=0', '-desktop', 'Taube Bot'],
  ];
}

export function xfceCommands(): string[][] {
  return [
    ['xfsettingsd', '--no-daemon'],
    ['xfwm4', '--compositor=off'],
    ['xfdesktop'],
    ['xfce4-panel'],
  ];
}

function fileRules(readOnly: string[], writable: string[]) {
  return [
    '--landlock-access=fs',
    '--landlock-rule=path-beneath:read-file,read-dir,execute:/usr',
    ...['/etc', '/proc', '/sys', ...readOnly].map(
      (path) => '--landlock-rule=path-beneath:read-file,read-dir:' + path,
    ),
    ...[DESKTOP_HOME, '/tmp', '/dev', ...writable].map(
      (path) =>
        '--landlock-rule=path-beneath:read-file,read-dir,write-file,remove-dir,remove-file,make-dir,make-reg,make-sock,make-fifo,make-sym,refer,truncate:' +
        path,
    ),
  ];
}

/**
 * Chrome with CDP on file descriptors 3 and 4 only. `--no-sandbox` because Docker's
 * seccomp profile forbids user namespaces and `no-new-privileges` the setuid sandbox; the
 * separate desktop user keeps the browser away from the agent's files instead.
 */
export function chromiumArgv(geometry: Geometry): string[] {
  return [
    'setpriv',
    ...fileRules([], []),
    '--landlock-rule=path-beneath:read-file:' + XAUTHORITY,
    '--',
    '/usr/lib/taube-chrome/chrome',
    '--ozone-platform=x11',
    '--remote-debugging-pipe',
    `--user-data-dir=${DESKTOP_HOME}/.config/taube-chromium`,
    `--window-size=${geometry.width},${geometry.height}`,
    '--window-position=0,0',
    '--start-maximized',
    '--no-sandbox',
    '--test-type',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--disable-sync',
    '--password-store=basic',
    '--disable-features=Translate,MediaRouter',
    '--log-level=3',
    'about:blank',
  ];
}

/** Variables the desktop processes get; everything else of the root exec stays behind. */
export function desktopEnv(env: Readonly<Record<string, string | undefined>>) {
  return {
    PATH: env['PATH'] ?? '/usr/local/bin:/usr/bin:/bin',
    ...(env['TZ'] === undefined ? {} : { TZ: env['TZ'] }),
    HOME: DESKTOP_HOME,
    USER: DESKTOP_USER,
    LOGNAME: DESKTOP_USER,
    LANG: 'C.UTF-8',
    GTK_THEME: 'Adwaita:dark',
    SHELL: '/bin/bash',
    XDG_CURRENT_DESKTOP: 'XFCE',
    XDG_RUNTIME_DIR: PRIVATE_DIR,
    DBUS_SESSION_BUS_ADDRESS: 'unix:path=' + PRIVATE_DIR + '/bus',
    DISPLAY,
    XAUTHORITY,
  };
}

export interface Identity {
  readonly uid: number;
  readonly env: Readonly<Record<string, string | undefined>>;
  /** UID of `taube-desktop`, when known. */
  readonly desktopUid?: number | undefined;
}

/** Drops every capability on the way; needs CAP_SETUID and CAP_SETGID, so root only. */
const DROP_TO_DESKTOP = [
  `--reuid=${DESKTOP_USER}`,
  `--regid=${DESKTOP_USER}`,
  '--init-groups',
  '--inh-caps=-all',
  '--ambient-caps=-all',
  '--no-new-privs',
];

/** The supervisor's command: as the desktop user, once per container (flock). */
export function supervisorLaunch(settings: DesktopSettings, identity: Identity) {
  const asDesktop = identity.desktopUid !== undefined && identity.uid === identity.desktopUid;
  if (identity.uid !== 0 && !asDesktop) throw new Error('desktop.wrong-user');
  const supervise = [
    ...['flock', '--nonblock', '--no-fork', '--conflict-exit-code', String(LOCK_HELD_EXIT)],
    SUPERVISOR_LOCK,
    ...[TAUBE_LIVE, 'supervise', size(settings.geometry), String(settings.idleMinutes)],
  ];
  return {
    argv: [
      'setpriv',
      ...(asDesktop ? ['--no-new-privs'] : DROP_TO_DESKTOP),
      ...fileRules(['/opt/taube-skills'], [RUN_DIR]),
      '--',
      ...supervise,
    ],
    env: desktopEnv(identity.env),
  };
}

/** A desktop process that gets SIGKILL when the supervisor dies, also by SIGKILL. */
export const withParentDeath = (argv: readonly string[]): string[] => [
  'setpriv',
  '--pdeathsig',
  'KILL',
  '--',
  ...argv,
];

// XFCE first creates placeholder windows and positions its panel at the top.
// Xwininfo lists geometry relative to the frame, followed by absolute coordinates.
export function xfceReady(tree: string, { width, height }: Geometry) {
  const lines = tree.split('\n');
  const desktop = lines.some(
    (line) => line.includes('"Xfdesktop"') && line.includes(` ${width}x${height}+0+0`),
  );
  return (
    desktop &&
    lines.some((line) => {
      if (!line.includes('"Xfce4-panel"')) return false;
      const match = line.match(/\s(\d+)x(\d+)\+\d+\+\d+\s+\+0\+(\d+)\s*$/);
      return (
        match &&
        Number(match[1]) === width &&
        Number(match[2]) >= 50 &&
        Number(match[2]) + Number(match[3]) === height
      );
    })
  );
}
