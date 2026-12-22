// Docker smoke of the on-demand desktop (apps/ta README, "Desktop and browser").
//   TAUBE_SMOKE_IMAGE=taube-bot/agent:review-<tag> bun nx smoke-desktop deploy-checks
// Synthetic and offline: containers `taube-desktop-smoke-*` with --network none, the
// flags of the launcher's agent template and a fake token. Touches nothing else.
import { handshake, openBridge, typeKey, type BridgeClient } from './bridge-client';
import { killExec, removeContainer, sh, SMOKE_PREFIX, startContainer, until } from './docker';
import { callBrowserTool } from './mcp-client';

const IMAGE = process.env['TAUBE_SMOKE_IMAGE'] ?? '';
const RUN = crypto.randomUUID().slice(0, 8);
const MAIN = `${SMOKE_PREFIX}${RUN}`;
const execId = (name: string) => `${MAIN}-${name}.${crypto.randomUUID()}`;
const PAGE =
  '<!doctype html><title>Synthetic form</title><textarea id="field" autofocus></textarea>';
const PAGE_SERVER = `Bun.serve({ hostname: '127.0.0.1', port: 8099, fetch: () => new Response(${JSON.stringify(PAGE)}, { headers: { 'content-type': 'text/html' } }) }); setInterval(() => {}, 1e9);`;

let failures = 0;
async function check(name: string, step: () => Promise<void>) {
  try {
    await step();
    console.log(`ok - ${name}`);
  } catch (error) {
    failures++;
    console.log(`not ok - ${name}\n  ${error instanceof Error ? error.message : String(error)}`);
  }
}
function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function fieldValue(): Promise<unknown> {
  const shot = await callBrowserTool(MAIN, 'snapshot', {});
  const elements = (shot.value['elements'] ?? []) as { tag: string; value?: string }[];
  return elements.find((element) => element.tag === 'textarea')?.value;
}

async function readyBridge(mode: 'view' | 'control', id: string): Promise<BridgeClient> {
  const bridge = openBridge(MAIN, mode, id);
  const first = await bridge.firstLine();
  assert(first === 'READY', `first line was ${JSON.stringify(first)}`);
  const init = await handshake(bridge);
  assert(!bridge.output().includes('\r'), 'the TTY turned LF into CRLF');
  assert(init.width === 1280 && init.height === 800, `geometry ${init.width}x${init.height}`);
  return bridge;
}

async function isolation() {
  await check('Xvnc, openbox, Chromium and the supervisor run as taube-desktop', async () => {
    // The root `taube-live desktop` is the bridge: root keeps it killable by the launcher.
    const ps = await sh(
      MAIN,
      'ps -eo user:20,args | grep -E "^\\S+ +(Xvnc|openbox|/usr/lib/chromium|.*taube-live supervise)" | grep -v grep',
    );
    const users = new Set(
      ps.stdout
        .trim()
        .split('\n')
        .map((line) => line.split(/\s+/)[0]),
    );
    assert(ps.stdout.trim() !== '' && users.size === 1 && users.has('taube-desktop'), ps.stdout);
  });
  await check('nothing listens on TCP and X has no abstract socket', async () => {
    const tcp = await sh(MAIN, `awk 'NR>1 && $4=="0A"' /proc/net/tcp /proc/net/tcp6`);
    const unix = await sh(
      MAIN,
      `awk 'NR>1 {print $NF}' /proc/net/unix | grep -c '^@/tmp/.X11-unix' || true`,
    );
    assert(tcp.stdout.trim() === '' && unix.stdout.trim() === '0', `${tcp.stdout} ${unix.stdout}`);
  });
  await check('desktop processes carry no credentials or exec IDs', async () => {
    const script =
      'for p in $(pgrep -u taube-desktop -x "taube-live|Xvnc|openbox|chromium"); do tr "\\0" "\\n" < /proc/$p/environ; done | grep -cE "CLAUDE|TAUBE_BOT|TOKEN" || true';
    const env = await sh(MAIN, script, 'taube-desktop');
    assert(env.stdout.trim() === '0', `found ${env.stdout.trim()} secret variables`);
  });
  await check('the desktop denies reads even with permissive directory modes', async () => {
    const read = await sh(MAIN, 'cat /tmp/read-probe');
    assert(read.stdout.trim() === 'denied', 'desktop file access check failed');
  });
}

async function drive() {
  await sh(MAIN, `nohup bun -e ${JSON.stringify(PAGE_SERVER)} >/dev/null 2>&1 &`);
  await check('browser tools drive the visible browser', async () => {
    const opened = await until(
      'page server',
      async () => {
        const answer = await callBrowserTool(MAIN, 'navigate', { url: 'http://127.0.0.1:8099/' });
        return answer.isError ? undefined : answer;
      },
      20_000,
    );
    assert(opened.value['title'] === 'Synthetic form', JSON.stringify(opened.value));
    const shot = await callBrowserTool(MAIN, 'screenshot', {});
    assert((shot.image ?? '').length > 1000, 'no screenshot image');
  });
}

const ended = async (bridge: BridgeClient | undefined) =>
  (await Promise.race([bridge?.exited, Bun.sleep(100)])) === undefined ? undefined : true;

async function takeover(viewer: BridgeClient) {
  const control = execId('control');
  let controller: BridgeClient | undefined;
  await check('view mode drops keys; control mode types and blocks automation', async () => {
    typeKey(viewer, 'x');
    await Bun.sleep(1000);
    controller = await readyBridge('control', control);
    const blocked = await callBrowserTool(MAIN, 'snapshot', {});
    const code = blocked.value['error'];
    assert(blocked.isError && code === 'desktop.manual-control', JSON.stringify(blocked.value));
    typeKey(controller, 'y');
    await Bun.sleep(1000);
  });
  await check('SIGKILL on the control exec releases control and automation resumes', async () => {
    await killExec(MAIN, control, 'KILL');
    await until('control bridge exit', () => ended(controller), 10_000);
    const read = async () => (await fieldValue().catch(() => undefined)) ?? undefined;
    const value = await until('tools resume', read, 15_000);
    assert(value === 'y', `field holds ${JSON.stringify(value)}, expected "y"`);
  });
  controller?.close();
}

async function idleShutdown(viewer: BridgeClient, viewId: string) {
  await check('the desktop stops after the idle time without connections', async () => {
    await killExec(MAIN, viewId, 'TERM');
    viewer.close();
    await until(
      'idle shutdown',
      async () => {
        const ps = await sh(MAIN, 'pgrep -c Xvnc || true');
        return ps.stdout.trim() === '0' ? true : undefined;
      },
      120_000,
    );
    const left = await sh(MAIN, 'ls /run/taube-live');
    assert(!left.stdout.includes('.sock'), left.stdout);
  });
}

async function capabilities() {
  const none = `${MAIN}-capnone`;
  const minimal = `${MAIN}-capmin`;
  try {
    await startContainer(IMAGE, none, ['--cap-drop', 'ALL']);
    await check('with cap-drop ALL the bridge fails closed before READY', async () => {
      const bridge = openBridge(none, 'view', execId('capnone'));
      const code = await bridge.exited;
      assert(code !== 0 && !bridge.output().includes('READY'), bridge.output());
      assert(bridge.output().includes('desktop.user-switch-failed'), bridge.output());
    });
    await startContainer(IMAGE, minimal, [
      '--cap-drop',
      'ALL',
      '--cap-add',
      'SETUID',
      '--cap-add',
      'SETGID',
    ]);
    await check('cap-drop ALL plus SETUID and SETGID is enough', async () => {
      const bridge = openBridge(minimal, 'view', execId('capmin'));
      assert((await bridge.firstLine()) === 'READY', bridge.output());
      await handshake(bridge);
      bridge.close();
    });
  } finally {
    await removeContainer(none);
    await removeContainer(minimal);
  }
}

async function main(): Promise<number> {
  if (!/:review-[\w.-]+$/.test(IMAGE)) {
    console.error('set TAUBE_SMOKE_IMAGE to a taube-bot/agent:review-* image');
    return 2;
  }
  try {
    await startContainer(IMAGE, MAIN);
    await sh(
      MAIN,
      `mkdir -p /opt/taube-skills && echo '{"desktop":true,"browser":true,"takeover":true,"resolution":"1280x800","idleMinutes":1}' >/opt/taube-skills/live.json`,
    );
    await installReadProbe();
    const viewId = execId('view');
    let viewer: BridgeClient | undefined;
    await check('a view bridge prints READY first and relays the RFB handshake', async () => {
      viewer = await readyBridge('view', viewId);
    });
    if (!viewer) return 1;
    await isolation();
    await drive();
    await takeover(viewer);
    await idleShutdown(viewer, viewId);
    await capabilities();
  } finally {
    await removeContainer(MAIN);
  }
  console.log(failures === 0 ? 'desktop smoke passed' : `${failures} desktop smoke checks failed`);
  return failures === 0 ? 0 : 1;
}

process.exit(await main());

// Exercise the actual supervisor policy via the X readiness probe in the disposable image.
async function installReadProbe() {
  const result = await sh(
    MAIN,
    `set -eu
    for dir in /root /run/taube-bot /workspace /agents; do
      mkdir -p "$dir"
      chmod 755 "$dir"
      echo synthetic >"$dir/probe"
      chmod 644 "$dir/probe"
    done
    cat >/usr/local/bin/xdpyinfo <<'SCRIPT'
#!/bin/sh
for file in /root/probe /run/taube-bot/probe /workspace/probe /agents/probe; do
  if cat "$file" >/dev/null 2>&1; then echo readable >/tmp/read-probe; exit 1; fi
done
echo denied >/tmp/read-probe
exec /usr/bin/xdpyinfo
SCRIPT
    chmod 755 /usr/local/bin/xdpyinfo`,
  );
  assert(result.code === 0, 'could not prepare the read probe');
}
