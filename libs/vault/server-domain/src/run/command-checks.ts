import { BLOCKED_PROGRAMS, VAULT_ERROR } from '@taube-bot/vault/contracts';
import type { ReleasedSecret } from '../release';

export type CommandRefusal =
  | typeof VAULT_ERROR.commandBlocked
  | typeof VAULT_ERROR.programNotAllowed
  | typeof VAULT_ERROR.hostNotAllowed;

/**
 * The base name of argv[0] as `exec` runs it: the part after the last `/`. `gh/`, `.` and
 * `..` name no program; such a name never matches a program list.
 */
export function programName(program: string): string | undefined {
  const name = program.slice(program.lastIndexOf('/') + 1);
  return name === '' || name === '.' || name === '..' ? undefined : name;
}

const positionalsOf = (args: readonly string[]) => args.filter((arg) => !arg.startsWith('-'));
const startsWith = (words: readonly string[], prefix: readonly string[]) =>
  prefix.every((word, index) => words[index] === word);
const isShowToken = (arg: string) =>
  arg === '-t' || arg === '--show-token' || arg.startsWith('--show-token=');

/** `gh auth token` and `gh auth status --show-token` print the token they were given. */
function printsGhToken(args: readonly string[]): boolean {
  const words = positionalsOf(args);
  if (startsWith(words, ['auth', 'token'])) return true;
  return startsWith(words, ['auth', 'status']) && args.some(isShowToken);
}

const PROC = '/proc/';

/**
 * Spec §5.3 blocklist: `printenv`, `env`, `set`, `gh auth token`, `gh auth status
 * --show-token` and any argument with `/proc/`, also a `cwd` below `/proc`, from where a
 * relative path reaches it. It catches mistakes, not a determined agent.
 */
export function isBlocked(argv: readonly string[], cwd: string): boolean {
  const [program = '', ...args] = argv;
  const name = programName(program);
  if ((BLOCKED_PROGRAMS as readonly (string | undefined)[]).includes(name)) return true;
  if (name === 'gh' && printsGhToken(args)) return true;
  return `${cwd}/`.startsWith(PROC) || argv.some((arg) => arg.includes(PROC));
}

/** Spec §5.3 step 2: the base name of argv[0] is on the program list of every entry used. */
export function isProgramAllowed(argv: readonly string[], secrets: readonly ReleasedSecret[]) {
  const name = programName(argv[0] ?? '');
  return name !== undefined && secrets.every(({ programs }) => programs.includes(name));
}

/** `scheme://host…` anywhere in an argument, also behind `--url=` or inside a header. */
const URL_PATTERN = /[A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s"'<>]+/g;
/** `user@host:path` as git and ssh take it. */
const SCP_PATTERN = /^[A-Za-z0-9._-]+@([A-Za-z0-9.-]+):/;

function hostsIn(arg: string): string[] {
  const urls = [...arg.matchAll(URL_PATTERN)].map(([url]) => URL.parse(url)?.hostname ?? url);
  const scp = SCP_PATTERN.exec(arg)?.[1];
  return scp === undefined ? urls : [...urls, scp];
}

const belongsTo = (hostname: string, host: string) => {
  const name = hostname.toLowerCase().replace(/\.$/, '');
  return name === host || name.endsWith(`.${host}`);
};

/**
 * Whether every URL or `user@host:` argument names the host of every entry used that has
 * one, or a subdomain of it. A guard against sending a value to the wrong host by mistake:
 * it cannot see hosts in config files, redirects or options such as curl's `--connect-to`.
 */
export function hostsMatch(argv: readonly string[], secrets: readonly ReleasedSecret[]) {
  const hosts = secrets.flatMap(({ host }) => (host === null ? [] : [host]));
  const named = argv.slice(1).flatMap(hostsIn);
  return named.every((hostname) => hosts.every((host) => belongsTo(hostname, host)));
}

/** The first rule the command breaks (spec §5.3 step 2), after the vault released the values. */
export function refusalOf(
  { argv, cwd }: { readonly argv: readonly string[]; readonly cwd: string },
  secrets: readonly ReleasedSecret[],
): CommandRefusal | undefined {
  if (isBlocked(argv, cwd)) return VAULT_ERROR.commandBlocked;
  if (!isProgramAllowed(argv, secrets)) return VAULT_ERROR.programNotAllowed;
  if (!hostsMatch(argv, secrets)) return VAULT_ERROR.hostNotAllowed;
  return undefined;
}
