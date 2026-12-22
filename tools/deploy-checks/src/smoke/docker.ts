// Docker helpers of the desktop smoke. Only synthetic containers named
// `taube-desktop-smoke-*` from a `:review-*` image; never compose, never `:current`.

export const SMOKE_PREFIX = 'taube-desktop-smoke-';

/** Flags of the launcher's agent template (container-template.ts), offline. */
export const TEMPLATE_FLAGS = [
  '--init',
  '--security-opt',
  'no-new-privileges',
  '--pids-limit',
  '1024',
  '--memory',
  '2g',
  '--memory-swap',
  '2g',
  '--network',
  'none',
  '--tmpfs',
  '/run/taube-bot:size=16m,mode=0700',
  '-e',
  'CLAUDE_CODE_OAUTH_TOKEN=synthetic-smoke-token',
];

/**
 * Copy of KILL_SCRIPT (libs/launcher/server-domain/src/operations/kill-script.ts), which
 * the launcher runs to end an exec; keep both in step.
 */
export const KILL_SCRIPT = [
  'for dir in /proc/[0-9]*; do',
  `  if tr '\\0' '\\n' < "$dir/environ" 2>/dev/null | grep -qx "TAUBE_BOT_EXEC_ID=$1"; then`,
  '    kill -s "$2" "${dir#/proc/}" 2>/dev/null',
  '  fi',
  'done',
  'true',
].join('\n');

export async function docker(...args: string[]) {
  const child = Bun.spawn(['docker', ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { code, stdout, stderr };
}

export async function sh(container: string, script: string, user?: string) {
  const prefix = user ? ['setpriv', `--reuid=${user}`, `--regid=${user}`, '--init-groups'] : [];
  return docker('exec', container, ...prefix, 'sh', '-c', script);
}

export async function startContainer(image: string, name: string, extra: readonly string[] = []) {
  if (!name.startsWith(SMOKE_PREFIX)) throw new Error(`refusing container name ${name}`);
  const run = await docker(
    'run',
    '-d',
    '--name',
    name,
    ...TEMPLATE_FLAGS,
    ...extra,
    image,
    'sleep',
    'infinity',
  );
  if (run.code !== 0) throw new Error(`docker run failed: ${run.stderr}`);
}

export async function removeContainer(name: string) {
  if (name.startsWith(SMOKE_PREFIX)) await docker('rm', '-f', name);
}

export async function killExec(container: string, execId: string, signal: 'TERM' | 'KILL') {
  return docker('exec', container, 'sh', '-c', KILL_SCRIPT, 'sh', execId, signal);
}

export async function until<T>(
  what: string,
  probe: () => Promise<T | undefined>,
  timeoutMs: number,
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await probe();
    if (value !== undefined) return value;
    await Bun.sleep(250);
  }
  throw new Error(`timed out: ${what}`);
}
