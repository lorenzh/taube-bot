import { readPolicy } from './policy';
// taube-live: the desktop of the agent container (README "Desktop and browser").
//   taube-live desktop <view|control> <WxH> <idle minutes>   bridge, started by the server
//   taube-live supervise <WxH> <idle minutes>                 started by taube-live itself
import { parseDesktopArgs, parseSuperviseArgs } from './args';
import { runBridge } from './bridge';
import { VNC_SOCKET } from './desktop.constants';
import { ensureDesktop, processEnsureDeps } from './ensure';
import { supervise } from './supervisor';

const USAGE = 'usage: taube-live desktop <view|control> <WxH> <idle-minutes>\n';
const EXIT_USAGE = 64;

/** `stty raw -echo` on the exec's TTY; also clears OPOST, so LF stays LF. */
async function rawMode(): Promise<void> {
  if (!process.stdin.isTTY) return;
  const stty = Bun.spawn(['stty', 'raw', '-echo'], { stdin: 'inherit', stdout: 'ignore' });
  if ((await stty.exited) !== 0) throw new Error('desktop.tty-failed');
}

async function main(argv: readonly string[]): Promise<number> {
  const supervised = parseSuperviseArgs(argv);
  if (supervised) return supervise(supervised);
  const args = parseDesktopArgs(argv);
  if (!args) {
    process.stderr.write(USAGE);
    return EXIT_USAGE;
  }
  const policy = readPolicy();
  if (!policy.desktop || (args.mode === 'control' && !policy.takeover)) return 1;
  return runBridge(args.mode, {
    input: process.stdin,
    output: process.stdout,
    errors: process.stderr,
    socketPath: VNC_SOCKET,
    rawMode,
    ensureDesktop: () => ensureDesktop(args, processEnsureDeps),
  });
}

process.exit(await main(process.argv.slice(2)));
