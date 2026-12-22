import { expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../run';
import { createTestIo, json } from '../test-io';

it('rejects arbitrary programs or additional words before any request', async () => {
  const test = createTestIo(() => json({ accepted: true }));
  for (const command of [
    ['env'],
    ['bun', 'run', 'test', '--token'],
    ['ta', 'vault', 'get'],
    ['git', 'status', ';'],
    ['bun', 'run test'],
    ['bash', '-c', 'pwd'],
  ]) {
    expect(await run(['live', 'run', '--', ...command], test.io)).toBe(2);
  }
  expect(test.requests).toHaveLength(0);
});

it('stops before execution if nobody is watching', async () => {
  const test = createTestIo(() => json({ accepted: false }));
  let attempted = false;
  expect(
    await run(['live', 'run', '--', 'pwd'], {
      ...test.io,
      cwd: () => {
        attempted = true;
        throw Error('must not launch');
      },
    }),
  ).toBe(1);
  expect(test.requests).toHaveLength(1);
  expect(attempted).toBe(false);
});

it('passes only recognized lines to the owner and keeps a failing exit status', async () => {
  const test = createTestIo(() => json({ accepted: true }));
  const cwd = mkdtempSync(join(tmpdir(), 'live-test-'));
  try {
    await Bun.write(
      join(cwd, 'package.json'),
      JSON.stringify({
        scripts: { test: "echo TOKEN=synthetic; echo ' 3 pass'; echo ' 1 fail' >&2; exit 7" },
      }),
    );
    expect(
      await run(['live', 'run', '--', 'bun', 'run', 'test'], { ...test.io, cwd: () => cwd }),
    ).toBe(7);
    const bodies = test.requests.map((r) => r.body);
    expect(test.requests.every((r) => r.url.pathname === '/agent/v1/live')).toBe(true);
    expect(bodies[0]).toMatchObject({ action: 'start', text: 'test' });
    expect(bodies.at(-1)).toMatchObject({ action: 'end', text: 'exit 7' });
    expect(JSON.stringify(bodies)).toContain('3 pass');
    expect(JSON.stringify(bodies)).toContain('1 fail');
    expect(JSON.stringify(bodies)).not.toContain('synthetic');
    expect(JSON.stringify(test.written)).not.toContain('synthetic');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

it('stops the process group when the watcher leaves during a batch', async () => {
  const test = createTestIo(({ body }) =>
    json({ accepted: (body as { action: string }).action !== 'output' }),
  );
  const cwd = mkdtempSync(join(tmpdir(), 'live-test-'));
  try {
    await Bun.write(
      join(cwd, 'package.json'),
      JSON.stringify({ scripts: { test: "echo '3 pass'; sleep 4" } }),
    );
    expect(
      await run(['live', 'run', '--', 'bun', 'run', 'test'], { ...test.io, cwd: () => cwd }),
    ).toBe(130);
    expect(test.requests.at(-1)?.body).toMatchObject({ action: 'end', text: 'exit 130' });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}, 2500);
