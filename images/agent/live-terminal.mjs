// Docker exec uses a raw outer TTY. Only the inner PTY receives shell bytes.
import { dlopen } from 'bun:ffi';
import { chownSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';

const uid = 10001;
const lineLimit = 12000;
const idleMs = 10 * 60 * 1000;
const read = 'read-file,read-dir';
const write =
  'execute,write-file,remove-dir,remove-file,make-dir,make-reg,make-sock,make-fifo,make-sym,refer,truncate';
const rule = (path, access) => '--landlock-rule=path-beneath:' + access + ':' + path;
const shell = (home) => [
  '/usr/bin/setpriv',
  '--nnp',
  '--reuid=' + uid,
  '--regid=' + uid,
  '--clear-groups',
  '--pdeathsig=KILL',
  '--landlock-access=fs',
  rule('/usr', read + ',execute'),
  rule('/etc', read),
  rule('/workspace', read + ',' + write),
  rule(home, read + ',' + write),
  ...['null', 'tty', 'zero', 'urandom', 'random'].map((name) =>
    rule('/dev/' + name, 'read-file,write-file'),
  ),
  '/bin/bash',
  '--noprofile',
  '--norc',
  '-c',
  'printf "READY"; exec /bin/bash --noprofile --norc -i',
];

// Adopt orphaned descendants, including jobs that started their own session.
// Only signal our direct children. Their survivors then become our children.
function adoptJobs() {
  const { symbols } = dlopen('libc.so.6', {
    waitpid: { args: ['i32', 'ptr', 'i32'], returns: 'i32' },
    prctl: { args: ['i32', 'u64', 'u64', 'u64', 'u64'], returns: 'i32' },
  });
  const SET_CHILD_SUBREAPER = 36;
  if (symbols.prctl(SET_CHILD_SUBREAPER, 1, 0, 0, 0) !== 0) process.exit(1);
  // Only after Bun reaps its own child. Detached jobs otherwise stay zombies.
  return () => {
    const WNOHANG = 1;
    while (symbols.waitpid(-1, null, WNOHANG) > 0) {
      // Reap all exited children.
    }
  };
}
function children() {
  const tasks = '/proc/self/task';
  return readdirSync(tasks).flatMap((tid) => {
    try {
      return readFileSync(tasks + '/' + tid + '/children', 'utf8')
        .trim()
        .split(' ')
        .map(Number)
        .filter((pid) => pid > 1);
    } catch {
      return [];
    }
  });
}

const resources = {};
let stopping = false;
process.on('uncaughtException', () => {
  if (stopping) process.exit(1);
  void stop(1);
});
if (
  !process.stdin.isTTY ||
  Bun.spawnSync(['/bin/stty', 'raw', '-echo'], { stdin: 'inherit' }).exitCode !== 0
)
  process.exit(1);
const reap = adoptJobs();
resources.home = mkdtempSync('/tmp/terminal-');
chownSync(resources.home, uid, uid);

async function stop(code = 0) {
  if (stopping) return;
  const { home, terminal, child } = resources;
  stopping = true;
  process.stdin.pause();
  for (let i = 0; i < 100; i++) {
    if (child && (child.exitCode !== null || child.signalCode !== null)) reap();
    const jobs = children();
    if (!jobs.length) break;
    for (const pid of jobs) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // A job may have already exited.
      }
    }
    await Bun.sleep(10);
  }
  terminal?.close();
  if (home) rmSync(home, { force: true, recursive: true });
  process.exit(code);
}

let marker = '';
const startup = setTimeout(() => stop(1), 5000);
const deadline = setTimeout(() => stop(), idleMs);
function output(_, bytes) {
  if (stopping) return;
  if (marker !== 'READY') {
    const prefix = bytes.subarray(0, 5 - marker.length);
    marker += Buffer.from(prefix).toString();
    if (!'READY'.startsWith(marker)) return void stop(1);
    if (marker !== 'READY') return;
    clearTimeout(startup);
    process.stdout.write('READY\n');
    bytes = bytes.subarray(prefix.length);
  }
  const size = (lineLimit / 4) * 3;
  for (let i = 0; i < bytes.length; i += size) {
    if (!process.stdout.write(Buffer.from(bytes.subarray(i, i + size)).toString('base64') + '\n'))
      return void stop(1);
  }
}

resources.terminal = new Bun.Terminal({ data: output });
resources.child = Bun.spawn(shell(resources.home), {
  terminal: resources.terminal,
  cwd: '/workspace',
  env: {
    HOME: resources.home,
    TMPDIR: resources.home,
    PATH: '/usr/local/bin:/usr/bin:/bin',
    TERM: 'xterm-256color',
    LANG: 'C.UTF-8',
    HISTFILE: '/dev/null',
    HISTSIZE: '0',
    SHELL: '/bin/bash',
    PS1: 'workspace:\\w $ ',
  },
});
void resources.child.exited.then(() => stop(marker === 'READY' ? 0 : 1));
function input(line) {
  if (line.length > lineLimit || marker !== 'READY') return void stop(1);
  deadline.refresh();
  if (line === 'ping') return;
  if (line === 'close') return void stop();
  const resize = /^resize ([1-9]\d{0,3}) ([1-9]\d{0,3})$/u.exec(line);
  if (resize) return resources.terminal.resize(Number(resize[1]), Number(resize[2]));
  const bytes = Buffer.from(line, 'base64');
  if (bytes.length === 0 || bytes.toString('base64') !== line) return void stop(1);
  resources.terminal.write(bytes);
}

let pending = '';
process.stdin.on('data', (bytes) => {
  const lines = (pending + bytes.toString('latin1')).split('\n');
  pending = lines.pop();
  if (pending.length > lineLimit) return void stop(1);
  for (const line of lines) if (!stopping) input(line);
});
for (const event of ['end', 'error', 'close']) process.stdin.on(event, () => stop());
for (const signal of ['SIGHUP', 'SIGINT', 'SIGTERM']) process.on(signal, () => stop());
process.stdout.on('error', () => stop(1));
