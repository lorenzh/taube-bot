// Run explicitly with Bun and a local agent image. No host data beyond the bridge.
import { strict as assert } from 'node:assert';
import { join } from 'node:path';

const bridge = '/usr/local/lib/taube-bot/live-terminal.mjs';
let pending = '',
  ready = false,
  output = '',
  clean = false;
const terminal = new Bun.Terminal({
  data(_, bytes) {
    pending += Buffer.from(bytes).toString('ascii');
    const lines = pending.split('\n');
    pending = lines.pop();
    for (const line of lines) {
      if (!ready) {
        assert.equal(line, 'READY');
        ready = true;
      } else if (line === 'CLEAN\r' || line === 'CLEAN') clean = true;
      else {
        assert.match(line, /^[a-zA-Z0-9+/]{1,12000}={0,2}$/u);
        assert(line.length <= 12000);
        output += Buffer.from(line, 'base64').toString();
      }
    }
  },
});
terminal.setRawMode(true);
const setup = `
set -eu
mkdir /agents
for dir in /root /run /agents /tmp /workspace; do echo synthetic >"$dir/probe"; done
ln -s /run/probe /workspace/link
export SYNTHETIC_PROBE=hidden
/usr/local/bin/bun --no-env-file ${bridge}
if pgrep -u 10001 >/dev/null; then exit 1; fi
echo CLEAN`;
const name = 'taube-terminal-smoke-' + crypto.randomUUID();
const args = [
  'docker',
  'run',
  '--rm',
  '--init',
  '--pull=never',
  '--network',
  'none',
  '--security-opt',
  'no-new-privileges',
  '-w',
  '/',
  '--mount',
  'type=bind,src=' + join(import.meta.dir, 'live-terminal.mjs') + ',dst=' + bridge + ',readonly',
];
const image = process.argv[2] ?? 'taube-bot/agent:current';
const denied = Bun.spawnSync(
  [
    ...args,
    '-t',
    '--cap-drop=SETUID',
    '--entrypoint',
    '/usr/local/bin/bun',
    image,
    '--no-env-file',
    bridge,
  ],
  { timeout: 8000 },
);
assert.equal(denied.exitCode, 1);
assert.equal(denied.stdout.length, 0);
const docker = Bun.spawn(
  [...args, '--name', name, '-it', '--entrypoint', '/bin/sh', image, '-c', setup],
  { terminal },
);
async function waitFor(test) {
  for (let i = 0; i < 500; i++) {
    if (test()) return;
    if (docker.exitCode !== null) break;
    await Bun.sleep(20);
  }
  throw Error('terminal smoke timed out');
}
try {
  await waitFor(() => ready);
  terminal.write('ping\nresize 111 33\n');
  const command = `test "$HISTSIZE" = 0 || exit 6
  test "$(id -u):$(id -g):$(id -G)" = 10001:10001:10001 || exit 1
  test "$PWD" = /workspace && test "$(stty size)" = "33 111" || exit 2
  test "$(cat probe)" = synthetic && test -z "$SYNTHETIC_PROBE$TAUBE_BOT_API" || exit 3
  test "$HISTFILE" = /dev/null || exit 4
  for f in /root/probe /agents/probe /run/probe /proc/version /tmp/probe link; do if cat "$f" >/dev/null 2>&1; then exit 5; fi; done
  setsid sleep 300 </dev/null >/dev/null 2>&1 &
  sleep 0.1
  printf '%20000s%s%s\\n' '' smoke -ok
  sleep 300
  `;
  terminal.write(Buffer.from(command).toString('base64') + '\n');
  await waitFor(() => output.includes('smoke-ok'));
  terminal.write('close\n');
  await waitFor(() => clean);
  assert.equal(await docker.exited, 0);
  console.log('Isolated agent terminal smoke passed');
} finally {
  if (docker.exitCode === null) {
    docker.kill();
    Bun.spawnSync(['docker', 'rm', '-f', name]);
  }
  terminal.close();
}
