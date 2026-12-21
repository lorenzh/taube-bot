import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { useFakeLauncher } from '@taube-bot/platform/launcher-client/testing';
import type { VaultRunFrame, VaultRunInput } from '@taube-bot/vault/contracts';
import {
  CANARY,
  createTestVault,
  databaseContains,
  githubEntry,
  RESEARCH,
  setValuesAsApp,
} from '../testing';
import { processLauncher } from '../testing/process-launcher';
import { collect, createTestRunner, outputOf, requestOf, started } from '../testing/runner';

// Spec §5 acceptance "Canary-Test": one entry with a unique canary value is used in 20
// commands, curl -v with Basic auth among them. The commands run as real local processes
// behind the fake launcher. Afterwards the canary is in no output to the agent, no audit
// row, no log line and no argv.

const PROGRAMS = ['cat', 'base64', 'basenc', 'jq', 'curl', 'tee', 'bash'];
const STDIN = { entry: 'canary', field: 'value' };
const ENV = [{ variable: 'TOKEN', entry: 'canary', field: 'value' }];

let server: ReturnType<typeof Bun.serve>;
let url: string;

beforeAll(() => {
  // Echoes what curl sent: headers as JSON, the query and the body.
  server = Bun.serve({
    port: 0,
    hostname: 'localhost',
    fetch: async (request) =>
      Response.json({
        headers: Object.fromEntries(request.headers),
        query: new URL(request.url).search,
        body: await request.text(),
      }),
  });
  url = `http://localhost:${server.port}/echo`;
});

afterAll(async () => {
  await server.stop(true);
});

type Command = { argv: string[] } & Partial<Pick<VaultRunInput, 'env' | 'stdin'>>;

const viaStdin = (argv: string[]): Command => ({ argv, stdin: STDIN, env: [] });
const viaEnv = (script: string): Command => ({ argv: ['bash', '-c', script], env: ENV });

function commands(): Command[] {
  return [
    viaStdin(['cat']),
    viaStdin(['base64']),
    viaStdin(['base64', '-w0']),
    viaStdin(['basenc', '--base64url']),
    viaStdin(['jq', '-R', '.']),
    viaStdin(['jq', '-Rr', '@uri']),
    viaStdin(['jq', '-Rr', '@base64']),
    viaStdin(['tee', '/dev/stderr']),
    viaEnv(`curl -v -sS -u "synthetic-user:$TOKEN" ${url}`),
    viaEnv(`curl -sS -H "X-Token: $TOKEN" ${url}`),
    viaEnv(`curl -sS --data-binary "$TOKEN" ${url}`),
    viaEnv(`curl -sS -G --data-urlencode "t=$TOKEN" ${url}`),
    viaEnv('echo "$TOKEN"'),
    viaEnv('printf %s "$TOKEN" | base64'),
    viaEnv('printf %s "${TOKEN:0:10}"; sleep 0.05; printf "%s\\n" "${TOKEN:10}"'),
    viaEnv('echo "$TOKEN" >&2'),
    viaEnv('jq -n --arg t "$TOKEN" "{t: \\$t}"'),
    viaEnv('echo "https://synthetic-user:$TOKEN@localhost/"'),
    viaEnv('printf %s "$TOKEN" | basenc --base64url'),
    viaEnv('printf %s "$TOKEN"; exit 3'),
  ];
}

describe('canary (spec §5 acceptance)', () => {
  const startFake = useFakeLauncher();

  it('§5: the canary used in 20 commands, curl -v with Basic auth among them, reaches the program only', async () => {
    const t = createTestVault();
    const entry = t.vault.user.create(
      githubEntry({
        name: 'canary',
        host: 'localhost',
        programs: PROGRAMS,
        secretFields: ['value'],
        confirmInterpreters: true,
      }),
    );
    if (!entry.ok) throw new Error(entry.code);
    setValuesAsApp(t.vault, entry.value.id, { value: CANARY });
    t.vault.user.assign(entry.value.id, RESEARCH);
    const program = processLauncher();
    const { client } = startFake(program.handlers);
    const { runner, logged } = createTestRunner(t, client);
    const frames: VaultRunFrame[] = [];

    for (const { argv, env = [], stdin = null } of commands()) {
      const input = { ...baseInput(), argv, env, stdin };
      const run = started(await runner.start(requestOf(input), new AbortController().signal));
      frames.push(...(await collect(run.frames)));
      await run.done;
    }

    const output = outputOf(frames);
    expect(frames.filter((frame) => frame.type === 'exit')).toHaveLength(20);
    expect(output).toContain('***');
    expect(output).toContain('Authorization: Basic');
    for (const form of [CANARY, Buffer.from(CANARY).toString('base64').slice(0, 24)]) {
      expect(output).not.toContain(form);
      expect(JSON.stringify(frames)).not.toContain(form);
      expect(databaseContains(t.db, form)).toBe(false);
      expect(logged.join('\n')).not.toContain(form);
    }
    expect(program.requests.map(({ argv }) => argv.join(' ')).join('\n')).not.toContain(CANARY);
    expect(
      program.requests.every(({ env, stdin }) => JSON.stringify({ env, stdin }).includes(CANARY)),
    ).toBe(true);
  });
});

function baseInput(): VaultRunInput {
  return {
    argv: ['cat'],
    cwd: '/',
    env: [],
    stdin: null,
    forwardedEnv: {},
    timeoutSeconds: 60,
    dispatcher: null,
  };
}
