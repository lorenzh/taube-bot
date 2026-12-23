import { sh, until } from './docker';
import { callComputerTool } from './mcp-client';

const DISPLAY_ENV = 'export DISPLAY=:1 XAUTHORITY=/run/taube-live/private/Xauthority';

// Child processes also use the Chrome executable. Count only browser processes,
// checking that the sole profile belongs to the instance controlled over CDP.
const BROWSER = `
test -x /usr/local/bin/taube-browser || exit 1
test "$(readlink -f /usr/local/lib/taube-bot/browser)" = /usr/lib/taube-chrome/chrome || exit 1
ps -ww -eo pid,comm,args | awk '
  $2 ~ /^(chrome|chromium)$/ && !/ --type=/ && !/ <defunct>/ {
    count++
    if ($2 != "chrome" || / --headless/ || !/ --remote-debugging-pipe/ ||
        !/ --user-data-dir=\\/home\\/taube-desktop\\/\\.config\\/taube-chromium( |$)/) exit 1
    print $1
  }
  END { if (count != 1) exit 1 }
'`;

async function browserPid(container: string) {
  // A freshly forked Chrome child can briefly have the parent command line.
  return until(
    'one visible Chrome profile',
    async () => {
      const pid = await sh(container, BROWSER);
      return !pid.code && /^\d+$/.test(pid.stdout.trim()) ? pid.stdout.trim() : undefined;
    },
    2000,
  );
}

function activeWindow(container: string, app: 'chrome' | 'mousepad') {
  return until(
    `focused ${app} window`,
    async () => {
      const probe = await sh(
        container,
        `${DISPLAY_ENV}
        id=$(xprop -root _NET_ACTIVE_WINDOW | grep -oE '0x[0-9a-fA-F]+' | head -1)
        xprop -id "$id" WM_CLASS | grep -qi '${app}' && echo "$id"`,
        'taube-desktop',
      );
      return probe.code === 0 ? probe.stdout.trim() : undefined;
    },
    10_000,
  );
}

async function clickLauncher(container: string, x: number) {
  const result = await callComputerTool(container, 'click', { x, y: 772 });
  if (result.isError) throw Error('panel click failed');
}

export async function checkBrowserLauncher(container: string) {
  const pid = await browserPid(container);
  const window = await activeWindow(container, 'chrome');
  await clickLauncher(container, 271);
  await activeWindow(container, 'mousepad');
  await clickLauncher(container, 327);
  if ((await activeWindow(container, 'chrome')) !== window) throw Error('different Chrome window');
  if ((await browserPid(container)) !== pid) throw Error('different Chrome process');
}
