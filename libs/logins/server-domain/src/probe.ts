import { ModeId, type Backend } from '@taube-bot/logins/contracts';
import type { LoginRecords } from '@taube-bot/logins/server-data';
import { parseSurface, surfacesArgv, FIXED_SESSION_MODES } from '@taube-bot/platform/taube';
import type { ContainerName } from '@taube-bot/platform/launcher-contracts';
import type { ExecSession } from '@taube-bot/platform/launcher-client';
import type { LoginOptions } from './ports';

const MAX_OUTPUT = 1024 * 1024;
// Budget for each rendered list in the 16 KiB global instruction layer.
const LIST_BUDGET = 1800;
const MARKUP_CHARS = 4;
const TIME_LIMIT = 60000;
const id = /^[a-zA-Z0-9._+:/-]{1,128}$/;
function ids(values: readonly string[] | null) {
  const list: string[] = [];
  let remaining = LIST_BUDGET;
  for (const value of values ?? []) {
    if (!id.test(value) || value.startsWith('sk-')) continue;
    remaining -= value.length + MARKUP_CHARS;
    if (remaining < 0) break;
    list.push(value);
  }
  return list;
}

export function expectedMode(records: LoginRecords, backend: Backend) {
  return backend === 'grok' ? (records.read(backend)?.mode ?? null) : FIXED_SESSION_MODES[backend];
}

async function capture(session: ExecSession, backend: Backend) {
  let output = '';
  for await (const frame of session.frames) {
    if (frame.type === 'error') break;
    if (frame.type === 'exit') {
      const parsed = parseSurface(output, backend);
      return frame.exitCode === 0 && parsed.ok && !parsed.value.modelError
        ? parsed.value
        : undefined;
    }
    if (frame.stream === 'stdout') output += frame.data;
    if (output.length > MAX_OUTPUT) break;
  }
  await session.kill('KILL');
  return undefined;
}

export interface Probe {
  backend: Backend;
  container: ContainerName;
  signal: AbortSignal;
  token?: string;
}

/** Never return launcher stderr, raw model errors or untrusted text to the UI or instructions. */
async function surface(
  { launcher, clock }: LoginOptions,
  { backend, container, signal, token }: Probe,
) {
  const timeout = new AbortController();
  const combined = AbortSignal.any([signal, timeout.signal]);
  const timer = clock.setTimer(() => timeout.abort(), TIME_LIMIT);
  const env = token ? { CLAUDE_CODE_OAUTH_TOKEN: token } : undefined;
  try {
    const opened = await launcher?.exec(
      container,
      { argv: surfacesArgv(backend), ...(env ? { env } : {}) },
      { signal: combined },
    );
    if (!opened?.ok) return undefined;
    return await capture(opened.value, backend);
  } finally {
    timer.cancel();
  }
}

export async function probe(options: LoginOptions, records: LoginRecords, input: Probe) {
  const { backend } = input;
  const found = await surface(options, input);
  if (input.signal.aborted) return;
  const advertised = found ?? { modeIds: null, modelIds: null, effortIds: null };
  const modes = ids(advertised.modeIds).filter((mode) => ModeId.safeParse(mode).success);
  const mode = expectedMode(records, backend);
  const state = !found ? 'probe-failed' : mode && modes.includes(mode) ? 'ready' : 'missing-mode';
  const models = ids(advertised.modelIds);
  const efforts = ids(advertised.effortIds);
  const previous = records.read(backend)?.state;
  records.save(backend, { state, models, efforts, modes });
  if (state !== 'ready' && state !== previous) options.warn?.(backend);
  options.refresh(backend, false);
  return state;
}
