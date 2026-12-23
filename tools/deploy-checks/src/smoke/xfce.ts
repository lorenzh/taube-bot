import { sh, until } from './docker';

const USER = 'taube-desktop';
const DISPLAY_ENV = 'export DISPLAY=:1 XAUTHORITY=/run/taube-live/private/Xauthority';

// A process alone may be stuck at the first-run panel dialog. Inspect mapped X
// windows on the same display that the RFB viewer receives, without saving pixels.
const VISIBLE = `
${DISPLAY_ENV}
visible() {
  for window in $(xwininfo -root -tree | awk -v class="$1" 'index(tolower($0), class) {print $1}'); do
    info=$(xwininfo -id "$window" 2>/dev/null) || continue
    echo "$info" | grep -q 'Map State: IsViewable' || continue
    echo "$info" | grep -Eq "$2" && return 0
  done
  return 1
}
visible xfdesktop 'Width: 1280$' && visible xfce4-panel 'Width: [1-9][0-9]{2,}$'
`;

export async function visibleDesktop(container: string) {
  await until(
    'mapped XFCE desktop and panel',
    async () => {
      const windows = await sh(container, VISIBLE, USER);
      return windows.code === 0 ? true : undefined;
    },
    20_000,
  );
}

const DISPLAY_PROCESSES = ['Xvnc', 'xfwm4', 'xfdesktop', 'xfce4-panel', 'dbus-daemon'];

export async function desktopProcesses(container: string, browser: boolean) {
  const processes = browser ? [...DISPLAY_PROCESSES, 'chrome'] : DISPLAY_PROCESSES;
  for (const name of processes) {
    const pattern = name === 'Xvnc' ? 'Xvnc|Xtigervnc' : name;
    const users = await sh(
      container,
      `ps -eo user:20,comm | awk '$2 ~ /^(${pattern})$/ {print $1}'`,
    );
    if (
      users.code ||
      !users.stdout.trim() ||
      users.stdout
        .trim()
        .split(/\s+/)
        .some((user) => user !== USER)
    )
      throw Error(`missing or incorrectly owned ${name}`);
  }
  const supervisor = await sh(container, 'pgrep -u taube-desktop -f "taube-live supervise"');
  if (supervisor.code !== 0) throw Error('missing unprivileged supervisor');
  if (!browser && (await sh(container, "pgrep -x 'chrome|chromium'")).code !== 1)
    throw Error('Chrome started without opt-in');
}

// The probe runs under the same uid, but the synthetic token passed to docker exec
// belongs to the probe itself. Collect the desktop PIDs before starting the probe.
export async function cleanEnvironment(container: string) {
  const pids = await sh(container, 'pgrep -u taube-desktop');
  if (pids.code || !/^\d+(?:\s+\d+)*$/.test(pids.stdout.trim())) throw Error('no desktop PIDs');
  const check = await sh(
    container,
    `
  seen=0
  for pid in ${pids.stdout.trim().split(/\s+/).join(' ')}; do
    file=/proc/$pid/environ
    [ -r "$file" ] || continue
    if tr '\\0' '\\n' < "$file" | grep -qE '^[^=]*(CLAUDE|TAUBE_BOT|TOKEN)[^=]*='; then exit 1; fi
    seen=$((seen+1))
  done
  test "$seen" -gt 0`,
    USER,
  );
  if (check.code !== 0) throw Error('could not verify credential-free desktop environment');
}

export async function noDesktopProcesses(container: string) {
  const check = await sh(container, 'pgrep -u taube-desktop');
  return check.code === 1 ? true : undefined;
}
