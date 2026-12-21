import { afterEach, describe, expect, it } from 'bun:test';
import type { ExecClientFrame, ExecSession } from '@taube-bot/platform/launcher-client';
import { agentContainerName, execIdFor } from '@taube-bot/platform/launcher-contracts';
import { AgentId } from '@taube-bot/shared/contracts';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { markedProcesses } from './marked-processes';
import { EXEC_ID_ENV, killExec, spawnExec } from './local-exec';

// The harness stands in for the launcher's `exec` (spec §8.1, §13); like the launcher, a
// kill reaches every process the exec started, detached ones included.

const started: ExecSession[] = [];
afterEach(async () => {
  await Promise.all(started.splice(0).map((session) => session.kill('KILL')));
});

function run(script: string, options: { stdin?: string; signal?: AbortSignal } = {}) {
  const execId = execIdFor(agentContainerName(AgentId.parse('research')), randomUUID());
  const session = spawnExec(
    {
      execId,
      argv: ['sh', '-c', script],
      cwd: tmpdir(),
      env: { PATH: '/usr/bin:/bin' },
      stdin: options.stdin,
    },
    options.signal,
  );
  started.push(session);
  return session;
}

async function framesOf(session: ExecSession): Promise<ExecClientFrame[]> {
  const frames: ExecClientFrame[] = [];
  for await (const frame of session.frames) frames.push(frame);
  return frames;
}

const text = (frames: ExecClientFrame[], stream: 'stdout' | 'stderr') =>
  frames
    .map((frame) => (frame.type === 'output' && frame.stream === stream ? frame.data : ''))
    .join('');

describe('local exec', () => {
  it('§8.1: gives stdout and stderr apart, then the exit code', async () => {
    const frames = await framesOf(run('echo out; echo err >&2; exit 3'));

    expect(text(frames, 'stdout')).toBe('out\n');
    expect(text(frames, 'stderr')).toBe('err\n');
    expect(frames.at(-1)).toEqual({ type: 'exit', exitCode: 3 });
  });

  it('§10.2: writes stdin and closes it, as for a prompt', async () => {
    const frames = await framesOf(run('cat', { stdin: 'Hello' }));

    expect(text(frames, 'stdout')).toBe('Hello');
  });

  it('§8.1: a kill reaches a detached child and ends the exec like Docker (128 + signal)', async () => {
    const session = run('(setsid sleep 30 &) ; sleep 30');
    await Bun.sleep(200);
    const marker = { name: EXEC_ID_ENV, value: session.execId };
    expect((await markedProcesses(marker)).length).toBeGreaterThanOrEqual(2);

    await killExec(session.execId, 'TERM');

    expect((await framesOf(session)).at(-1)).toEqual({ type: 'exit', exitCode: 143 });
    await Bun.sleep(100);
    expect(await markedProcesses(marker)).toEqual([]);
  });

  it('§8.1: an aborted reader gets no last frame, and the process runs on', async () => {
    const reader = new AbortController();
    const session = run('sleep 30', { signal: reader.signal });

    reader.abort();

    expect(await framesOf(session)).toEqual([]);
    expect(await markedProcesses({ name: EXEC_ID_ENV, value: session.execId })).not.toEqual([]);
  });

  it('§8.1: more input is refused, as for an exec without a TTY', async () => {
    expect(await run('true').input('code')).toEqual({ ok: false, code: 'launcher.exec-not-found' });
  });
});
