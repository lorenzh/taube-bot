import { afterEach, describe, expect, it } from 'bun:test';
import { AGENT_API_CLIENT, AGENT_API_ERROR } from '@taube-bot/agent-api/contracts';
import { processIo } from './io';
import { run } from './run';
import { TOKEN } from './test-io';

type Server = ReturnType<typeof Bun.serve>;
const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)));
});

const serve = (fetch: (request: Request) => Response): Server => {
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch });
  servers.push(server);
  return server;
};

describe('redirects (spec §8.2)', () => {
  it('§8.2: a redirect is refused, and the token never reaches its target', async () => {
    const seen: (string | null)[] = [];
    const elsewhere = serve((request) => {
      seen.push(request.headers.get('authorization'));
      return Response.json({ entries: [] });
    });
    const configured = serve(() => Response.redirect(`${elsewhere.url.href}agent/v1/vault`, 302));
    const printed: string[] = [];
    const io = {
      ...processIo,
      env: { [AGENT_API_CLIENT.addressEnv]: configured.url.href },
      readFile: async () => `${TOKEN}\n`,
      print: (text: string) => void printed.push(text),
    };

    const exit = await run(['vault', 'list'], io);

    expect(exit).toBe(1);
    expect(JSON.parse(printed.join(''))).toMatchObject({ code: AGENT_API_ERROR.unreachable });
    expect(seen).toEqual([]);
    expect(printed.join('')).not.toContain(TOKEN);
  });
});
