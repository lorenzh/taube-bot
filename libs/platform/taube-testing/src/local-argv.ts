import { TAUBE_BACKENDS, WORKSPACE_DIR } from '@taube-bot/platform/taube';

/** Where the argv of a container command points on this machine. */
export interface ArgvPlaces {
  /** Runs the Taube CLI: `bun` and the CLI's script. */
  readonly taube: readonly string[];
  /** The container's `/workspace`. */
  readonly workspace: string;
  /** The test adapter's target that stands in for every backend. */
  readonly target: string;
}

const isBackend = (value: string | undefined) =>
  TAUBE_BACKENDS.some((backend) => backend === value);

/**
 * The argv of `taube dispatch <backend> …` for the test adapter: the backend becomes the test
 * target, and `--session-mode` goes, because `taube-test-acp` offers no session modes and
 * Taube refuses a mode the adapter does not offer (`mode_unavailable`).
 */
function testTargetArgs(args: readonly string[], target: string): string[] {
  if (args[0] !== 'dispatch' || !isBackend(args[1])) return [...args];
  const rest = args.slice(2);
  const mode = rest.indexOf('--session-mode');
  const kept = mode === -1 ? rest : [...rest.slice(0, mode), ...rest.slice(mode + 2)];
  return ['dispatch', target, ...kept];
}

/**
 * The argv a container command runs with here (spec §13): `taube` is the pinned CLI on Bun,
 * `--cwd /workspace` is the container's workspace folder, and a new dispatch goes to the test
 * adapter. Everything else stays as the server sent it.
 */
export function localArgv(argv: readonly string[], places: ArgvPlaces): string[] {
  const [command, ...args] = argv;
  if (command !== 'taube') return [...argv];
  const mapped = testTargetArgs(args, places.target).map((arg, index, all) =>
    arg === WORKSPACE_DIR && all[index - 1] === '--cwd' ? places.workspace : arg,
  );
  return [...places.taube, ...mapped];
}
