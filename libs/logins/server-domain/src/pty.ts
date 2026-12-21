import type { Backend, BackendState, LoginSession } from '@taube-bot/logins/contracts';
import type { LoginRecords } from '@taube-bot/logins/server-data';
import type { ExecSession } from '@taube-bot/platform/launcher-client';
import { loginContainerName } from '@taube-bot/platform/launcher-contracts';
import { getSystemTimeZone } from '@taube-bot/shared/util';
import { loginPrompt, loginRejected, tokenFrom } from './output';
import type { LoginLauncher, LoginOptions } from './ports';
import { probe } from './probe';

const TEN_MINUTES = 600000;
const LIMITS = { memoryBytes: 1024 * 1024 * 1024, cpus: 1 };
const MAX_OUTPUT = 128 * 1024;
const COMMANDS: Record<Backend, string[]> = {
  claude: ['claude', 'setup-token'],
  grok: ['grok', 'login', '--device-auth'],
  codex: ['codex', 'login', '--device-auth'],
};

interface Attempt {
  backend: Backend;
  session: LoginSession;
  controller: AbortController;
  terminal?: ExecSession;
  submitted: boolean;
  result: BackendState['result'];
}

async function prepare(launcher: LoginLauncher, attempt: Attempt) {
  const {
    backend,
    controller: { signal },
  } = attempt;
  const name = loginContainerName(backend);
  const created = await launcher.recreate(name, {
    role: `login-${backend}`,
    limits: LIMITS,
    timezone: getSystemTimeZone(),
  });
  if (!created.ok || signal.aborted) return;
  const started = await launcher.start(name);
  if (!started.ok || signal.aborted) return;
  const request = { argv: COMMANDS[backend], tty: true, env: { NO_COLOR: '1', COLUMNS: '4096' } };
  const opened = await launcher.exec(name, request, { signal });
  if (!opened.ok || signal.aborted) return;
  attempt.terminal = opened.value;
  attempt.session.acceptsCode = backend === 'claude';
  return opened.value;
}

async function transcript(attempt: Attempt, terminal: ExecSession) {
  let text = '';
  for await (const frame of terminal.frames) {
    if (attempt.controller.signal.aborted || frame.type === 'error') return;
    if (frame.type === 'exit') return frame.exitCode === 0 ? text : undefined;
    text += frame.data;
    if (text.length > MAX_OUTPUT) return;
    if (attempt.submitted && loginRejected(text)) return;
    if (!attempt.submitted) Object.assign(attempt.session, loginPrompt(attempt.backend, text));
  }
  return undefined;
}

function stop(attempt: Attempt, result: 'cancelled' | 'timeout' | 'failed') {
  if (attempt.controller.signal.aborted) return;
  attempt.result = result;
  attempt.controller.abort();
}

async function login(
  options: LoginOptions,
  records: LoginRecords,
  attempt: Attempt,
  launcher: LoginLauncher,
) {
  const terminal = await prepare(launcher, attempt);
  if (!terminal) return;
  const text = await transcript(attempt, terminal);
  const {
    backend,
    controller: { signal },
  } = attempt;
  if (text === undefined || signal.aborted) return;
  const token = backend === 'claude' ? tokenFrom(text) : undefined;
  if (backend === 'claude') {
    if (!token || !options.cipher) return;
    records.save(backend, { sealed: options.cipher.seal(token), state: 'unknown' });
    options.refresh(backend, true);
  }
  attempt.session.url = null;
  attempt.session.acceptsCode = false;
  attempt.session.code = null;
  attempt.session.output = '';
  const container = loginContainerName(backend);
  await probe(options, records, { backend, container, signal, ...(token ? { token } : {}) });
  if (!signal.aborted) attempt.result = 'success';
}

/** The slot remains reserved until cleanup returns, including during cancellation. */
async function run(
  options: LoginOptions,
  records: LoginRecords,
  attempt: Attempt,
  launcher: LoginLauncher,
) {
  const timer = options.clock.setTimer(() => stop(attempt, 'timeout'), TEN_MINUTES);
  try {
    await login(options, records, attempt, launcher);
  } catch {
    stop(attempt, 'failed');
  } finally {
    timer.cancel();
    attempt.controller.abort();
    const removed = await launcher.remove(loginContainerName(attempt.backend));
    if (!removed.ok) attempt.result = 'cleanup-failed';
  }
}

function createAttempt(options: LoginOptions, backend: Backend): Attempt {
  const expiresAt = new Date(options.clock.now().getTime() + TEN_MINUTES).toISOString();
  const session = {
    id: crypto.randomUUID(),
    expiresAt,
    acceptsCode: false,
    code: null,
    url: null,
    output: '',
  };
  return {
    backend,
    session,
    controller: new AbortController(),
    result: 'failed',
    submitted: false,
  };
}

async function sendCode(attempt: Attempt, code: string) {
  if (!attempt.terminal || !attempt.session.acceptsCode || attempt.submitted) return false;
  attempt.submitted = true;
  attempt.session.acceptsCode = false;
  attempt.session.output = '';
  // The CLI treats a multi-character write as a paste, swallowing a trailing Enter.
  // Frame the validated code as a bracketed paste and send Enter outside it.
  const sent = await attempt.terminal.input(`\x1b[200~${code}\x1b[201~\r`);
  if (!sent.ok) stop(attempt, 'failed');
  return sent.ok;
}

export function sessions(options: LoginOptions, records: LoginRecords) {
  const active = new Map<Backend, Attempt>();
  const results = new Map<Backend, BackendState['result']>();
  const available = (backend: Backend) =>
    !!options.launcher && (backend !== 'claude' || !!options.cipher);
  return {
    view(backend: Backend) {
      const session = active.get(backend)?.session;
      return {
        available: available(backend),
        result: results.get(backend) ?? null,
        session: session ? { ...session } : null,
      };
    },
    begin(backend: Backend) {
      if (active.has(backend) || !available(backend) || !options.launcher) return false;
      const attempt = createAttempt(options, backend);
      active.set(backend, attempt);
      results.delete(backend);
      void run(options, records, attempt, options.launcher)
        .catch(() => {
          attempt.result = 'cleanup-failed';
        })
        .finally(() => {
          active.delete(backend);
          results.set(backend, attempt.result);
        });
      return true;
    },
    async input(backend: Backend, id: string, code?: string) {
      const attempt = active.get(backend);
      if (!attempt || attempt.session.id !== id || attempt.controller.signal.aborted) return false;
      if (code !== undefined) return backend === 'claude' && sendCode(attempt, code);
      stop(attempt, 'cancelled');
      return true;
    },
  };
}
