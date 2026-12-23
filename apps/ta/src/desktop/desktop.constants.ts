// Fixed layout of the on-demand desktop in the agent container. The image creates the
// user and the folders (images/agent/Dockerfile); nothing here comes from a request.

/** Unprivileged user of Xvnc, the window manager and Chromium; never root. */
export const DESKTOP_USER = 'taube-desktop';
export const DESKTOP_HOME = '/home/taube-desktop';

/** Owned by the desktop user, group `taube-desktop` (root is a member), mode 0750. */
export const RUN_DIR = '/run/taube-live';
/** Supervisor sockets, mode 0660: VNC for the bridge, CDP for `ta browser mcp`. */
export const VNC_SOCKET = `${RUN_DIR}/vnc.sock`;
export const CDP_SOCKET = `${RUN_DIR}/cdp.sock`;
export const COMPUTER_SOCKET = `${RUN_DIR}/computer.sock`;
/** Held by the supervisor (flock): one desktop per container. */
export const SUPERVISOR_LOCK = `${RUN_DIR}/supervisor.lock`;
export const SUPERVISOR_LOG = `${RUN_DIR}/supervisor.log`;
/** Mode 0700, desktop user only: the Xvnc socket and the X cookie. */
export const PRIVATE_DIR = `${RUN_DIR}/private`;
export const XVNC_SOCKET = `${PRIVATE_DIR}/xvnc.sock`;
export const XAUTHORITY = `${PRIVATE_DIR}/Xauthority`;

export const DISPLAY_NUMBER = 1;
export const DISPLAY = `:${DISPLAY_NUMBER}`;

export const TAUBE_LIVE = '/usr/local/bin/taube-live';

export const DEFAULT_GEOMETRY = { width: 1280, height: 800 } as const;
export const DEFAULT_IDLE_MINUTES = 10;

/** Exit code of `flock -n` when another supervisor holds the lock. */
export const LOCK_HELD_EXIT = 75;

/** First line a bridge writes on the VNC socket, before the RFB bytes. */
export const VNC_HELLO = { view: 'view\n', control: 'control\n' } as const;

/** Error code of a CDP command while the owner controls the desktop. */
export const MANUAL_CONTROL = 'desktop.manual-control';
export const BUSY = 'desktop.busy';
