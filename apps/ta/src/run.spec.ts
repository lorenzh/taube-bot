import { describe, expect, it } from 'bun:test';
import {
  AGENT_API_CLIENT,
  AGENT_API_ERROR,
  AGENT_API_LIMITS,
  errorBodyOf,
} from '@taube-bot/agent-api/contracts';
import { COMMANDS } from './commands';
import { run } from './run';
import { ADDRESS, createTestIo, json, TOKEN, type Answer } from './test-io';

const ENTRY = {
  id: 'entry-1',
  name: 'github',
  description: '',
  type: 'cli-token',
  host: 'github.com',
  programs: ['gh'],
  openFields: {},
  secretFields: [{ name: 'pat', isSet: false, setAt: null, keyLost: false }],
  outputMode: 'masked',
  state: 'requested',
  keyLost: false,
};

/** Runs `ta` against a fake server and returns what it printed, its exit code and its calls. */
async function ta(args: string[], answer: Answer = () => json({})) {
  const t = createTestIo(answer);
  const exit = await run(args, t.io);
  return { exit, out: t.printed.join('\n'), requests: t.requests, t };
}

describe('help (spec §4.1)', () => {
  it('§4.1: `ta --help` and `ta` describe every command', async () => {
    for (const args of [['--help'], []]) {
      const { exit, out, requests } = await ta(args);

      expect(exit).toBe(0);
      expect(requests).toEqual([]);
      for (const { path } of COMMANDS) expect(out).toContain(`ta ${path.join(' ')}`);
    }
  });

  it('§4.1: `ta <command> --help` describes the command and its options', async () => {
    for (const { path, spec } of COMMANDS) {
      const { exit, out, requests } = await ta([...path, '--help']);

      expect(exit).toBe(0);
      expect(requests).toEqual([]);
      expect(out).toContain(`Usage: ta ${path.join(' ')}`);
      for (const { name } of spec.options) expect(out).toContain(`--${name}`);
    }
  });

  it('§4.2: the help says who may call a command', async () => {
    expect((await ta(['agents', 'list', '--help'])).out).toContain('only the agent Taube');
    expect((await ta(['notify', '--help'])).out).toContain('every agent');
  });

  it('§4.1: `ta vault --help` lists the vault commands only', async () => {
    const { out } = await ta(['vault', '--help']);

    expect(out).toContain('ta vault get NAME');
    expect(out).not.toContain('ta notify');
  });
});

describe('output and errors (spec §4.1)', () => {
  it('§4.1: a success is one JSON document and exit 0', async () => {
    const { exit, out } = await ta(['notify', 'Done'], () => json({ sent: true, remaining: 29 }));

    expect(exit).toBe(0);
    expect(JSON.parse(out)).toEqual({ sent: true, remaining: 29 });
  });

  it('§4.1: an error of the server is {"error","code"} and exit 1', async () => {
    const body = errorBodyOf(AGENT_API_ERROR.forbidden);

    const { exit, out } = await ta(['agents', 'list'], () => json(body, 403));

    expect(exit).toBe(1);
    expect(JSON.parse(out)).toEqual({ error: body.error, code: 'agent-api.forbidden' });
  });

  it('§4.1: a wrong command line is {"error","code"} and exit 2, with no call', async () => {
    for (const args of [
      ['nope'],
      ['notify'],
      ['vault', 'get'],
      ['notify', 'a', 'b'],
      ['vault', 'list', '--x'],
    ]) {
      const { exit, out, requests } = await ta(args);

      expect(exit).toBe(2);
      expect(JSON.parse(out)).toMatchObject({ code: AGENT_API_ERROR.usage });
      expect(requests).toEqual([]);
    }
  });

  it('§4.1: the server being unreachable is an error, not a stack trace', async () => {
    const { exit, out } = await ta(['vault', 'list'], () => {
      throw new TypeError('connect ECONNREFUSED');
    });

    expect(exit).toBe(1);
    expect(JSON.parse(out)).toMatchObject({ code: AGENT_API_ERROR.unreachable });
  });

  it('§4.1: a call that times out is unreachable as well', async () => {
    const { exit, out } = await ta(['vault', 'list'], () => {
      throw new DOMException('timed out', 'TimeoutError');
    });

    expect(exit).toBe(1);
    expect(JSON.parse(out)).toMatchObject({ code: AGENT_API_ERROR.unreachable });
  });

  it('§4.1: an answer that is not the contract is bad-response, an error that has no body too', async () => {
    const wrongShape = await ta(['notify', 'Hi'], () => json({ sent: 'yes' }));
    const noBody = await ta(['notify', 'Hi'], () => new Response('<html>', { status: 502 }));

    for (const { exit, out } of [wrongShape, noBody]) {
      expect(exit).toBe(1);
      expect(JSON.parse(out)).toMatchObject({ code: AGENT_API_ERROR.badResponse });
    }
  });

  it('§8.2: an answer over the size cap is refused whatever its header says', async () => {
    const big = new Response(
      new ReadableStream({
        pull(controller) {
          controller.enqueue(new Uint8Array(1024 * 1024).fill(32));
        },
      }),
    );

    const { exit, out } = await ta(['vault', 'list'], () => big);

    expect(exit).toBe(1);
    expect(JSON.parse(out)).toMatchObject({ code: AGENT_API_ERROR.badResponse });
    expect(AGENT_API_CLIENT.responseMaxBytes).toBe(8 * 1024 * 1024);
  });
});

describe('the token and the address (spec §4.1, §8.2)', () => {
  it('§8.2: sends the token of the file as bearer to the address of TAUBE_BOT_API', async () => {
    const { requests } = await ta(['vault', 'list'], () => json({ entries: [] }));

    expect(requests).toHaveLength(1);
    expect(requests[0]?.url.href).toBe(`${ADDRESS}/agent/v1/vault`);
    expect(requests[0]?.headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(requests[0]?.redirect).toBe('error');
  });

  it('§4.1: without TAUBE_BOT_API it calls the server service of the Compose network', async () => {
    const t = createTestIo(() => json({ entries: [] }));
    const env = { ...t.io.env, [AGENT_API_CLIENT.addressEnv]: undefined };

    await run(['vault', 'list'], { ...t.io, env });

    expect(t.requests[0]?.url.origin).toBe('http://server:8081');
  });

  it('§8.2: without a token file there is no call and the error is no-token', async () => {
    const t = createTestIo(() => json({}), { files: {} });

    const exit = await run(['vault', 'list'], t.io);

    expect(exit).toBe(1);
    expect(t.requests).toEqual([]);
    expect(JSON.parse(t.printed.join(''))).toMatchObject({ code: AGENT_API_ERROR.noToken });
  });

  it('§8.2: a token file that is no token (too long) is no-token', async () => {
    const files = { [AGENT_API_CLIENT.tokenFile]: 'a'.repeat(AGENT_API_LIMITS.tokenMaxLength + 1) };
    const t = createTestIo(() => json({}), { files });

    await run(['vault', 'list'], t.io);

    expect(t.requests).toEqual([]);
  });

  it('§8.2: the token appears in no output, not even when the server fails', async () => {
    const results = [
      await ta(['vault', 'list'], () => json(errorBodyOf(AGENT_API_ERROR.unauthorized), 401)),
      await ta(['vault', 'list'], () => {
        throw new Error(`failed with ${TOKEN}`);
      }),
      await ta(['vault', '--help']),
    ];

    for (const { out } of results) expect(out).not.toContain(TOKEN);
  });

  it('§8.2: an address that is not http(s) is an error and nothing is sent', async () => {
    const t = createTestIo(() => json({}), { env: { [AGENT_API_CLIENT.addressEnv]: 'ftp://x' } });

    const exit = await run(['vault', 'list'], t.io);

    expect(exit).toBe(1);
    expect(t.requests).toEqual([]);
  });
});

describe('commands', () => {
  it('§4.2: ta notify posts the text', async () => {
    const { requests } = await ta(['notify', 'Build is green'], () =>
      json({ sent: true, remaining: 3 }),
    );

    expect(requests[0]).toMatchObject({ method: 'POST', body: { text: 'Build is green' } });
    expect(requests[0]?.url.pathname).toBe('/agent/v1/notify');
  });

  it('§4.2: ta vault get asks for the entry by name, encoded', async () => {
    const { out, requests } = await ta(['vault', 'get', 'git hub'], () => json(ENTRY));

    expect(requests[0]?.url.pathname).toBe('/agent/v1/vault/git%20hub');
    expect(JSON.parse(out)).toMatchObject({ name: 'github' });
  });

  it('§5.1: an answer with a field the contract does not name is refused, not printed', async () => {
    const { exit, out } = await ta(['vault', 'get', 'github'], () =>
      json({ ...ENTRY, value: 'leaked' }),
    );

    expect(exit).toBe(1);
    expect(JSON.parse(out)).toMatchObject({ code: AGENT_API_ERROR.badResponse });
    expect(out).not.toContain('leaked');
  });

  it('§5.2: ta vault create sends names and rules, never a value', async () => {
    const { requests } = await ta(
      [
        'vault',
        'create',
        '--name',
        'github',
        '--type',
        'cli-token',
        '--host',
        'github.com',
        '--program',
        'gh',
        '--program',
        'git',
        '--secret-field',
        'pat',
        '--open-field',
        'user=octo',
      ],
      () => json(ENTRY, 201),
    );

    expect(requests[0]).toMatchObject({
      method: 'POST',
      body: {
        name: 'github',
        type: 'cli-token',
        host: 'github.com',
        programs: ['gh', 'git'],
        secretFields: ['pat'],
        openFields: { user: 'octo' },
      },
    });
  });

  it('§5.2: ta vault create needs a name and a type', async () => {
    const { exit, requests } = await ta(['vault', 'create', '--secret-field', 'pat']);

    expect(exit).toBe(2);
    expect(requests).toEqual([]);
  });

  it('§5.2: ta vault update sends only the options that are given', async () => {
    const { requests } = await ta(
      ['vault', 'update', 'github', '--description', 'New', '--clear-host'],
      () => json(ENTRY),
    );

    expect(requests[0]).toMatchObject({
      method: 'PATCH',
      body: { description: 'New', host: null },
    });
    expect(requests[0]?.url.pathname).toBe('/agent/v1/vault/github');
  });

  it('§5.2: --open-field needs NAME=VALUE', async () => {
    const { exit } = await ta(['vault', 'update', 'github', '--open-field', 'user']);

    expect(exit).toBe(2);
  });

  it('§4.2: ta chat history asks for the agent and passes before and limit', async () => {
    const { requests } = await ta(
      ['chat', 'history', '--agent', 'research', '--before', '12', '--limit', '5'],
      () => json({ agentId: 'research', messages: [], nextBefore: null }),
    );

    expect(requests[0]?.url.pathname).toBe('/agent/v1/chat/research');
    expect(Object.fromEntries(requests[0]?.url.searchParams ?? [])).toEqual({
      before: '12',
      limit: '5',
    });
  });

  it('§4.2: ta agents create shows forbidden of the server as an error', async () => {
    const { exit, out } = await ta(['agents', 'create', '--json', '{}'], () =>
      json(errorBodyOf(AGENT_API_ERROR.forbidden), 403),
    );

    expect(exit).toBe(1);
    expect(JSON.parse(out).code).toBe('agent-api.forbidden');
  });
});

it('§9.5: ta subagents filters earlier runs and rejects unknown filters', async () => {
  const { exit, requests } = await ta(['subagents', '--status', 'finished'], () => json([]));
  expect(exit).toBe(0);
  expect(requests[0]?.url.href).toContain('/subagents?status=finished');
  expect((await ta(['subagents', '--status', 'unknown'])).requests).toHaveLength(0);
});
it('§4.3: submits fields or global text and prints the waiting proposal number', async () => {
  const result = { id: 19, message: 'Proposal #19 awaits confirmation' };
  const create = await ta(
    ['agents', 'create', '--json', '{"name":"Writer","backend":"codex"}'],
    () => json(result),
  );
  expect(create.exit).toBe(0);
  expect(create.requests[0]?.body).toMatchObject({ name: 'Writer' });
  expect(create.out).toContain('#19');
  const change = await ta(['global', 'setup', '--text', 'echo ok'], () => json(result));
  expect(change.requests[0]?.body).toEqual({ text: 'echo ok' });
  expect((await ta(['agents', 'update', 'writer', '--json', 'bad'])).requests).toHaveLength(0);
});

it('§7: ta routines validates the schedule input envelope before posting', async () => {
  const { exit, requests } = await ta(
    ['routines', 'add', '--name', 'Daily', '--schedule', '0 8 * * *', '--prompt', 'News'],
    () => json({ timezone: 'Europe/Berlin', routines: [], history: [], error: null }),
  );
  expect(exit).toBe(0);
  expect(requests[0]?.url.pathname).toEndWith('/routines');
  expect((await ta(['routines', 'remove', 'bad-id'])).requests).toHaveLength(0);
});
