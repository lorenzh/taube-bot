import { describe, expect, it } from 'bun:test';
import { AGENT_API_ERROR, AGENT_API_LIMITS } from '@taube-bot/agent-api/contracts';
import { AgentId, err, ok } from '@taube-bot/shared/contracts';
import { authenticate } from './authenticate';

const RESEARCH = AgentId.parse('research');
const TOKEN = 'T0ken-of_research';
const MAX = AGENT_API_LIMITS.tokenMaxLength;

/** A token check that remembers which tokens it was asked about. */
function checker() {
  const lookups: string[] = [];
  const verifyToken = (token: string) => {
    lookups.push(token);
    return token === TOKEN ? RESEARCH : undefined;
  };
  return { lookups, deps: { verifyToken } };
}

describe('authenticate', () => {
  it('§8.2: a live token names its agent', () => {
    const { deps } = checker();

    expect(authenticate(deps, `Bearer ${TOKEN}`)).toEqual(ok(RESEARCH));
  });

  it('§8.2: no header, another scheme, a bare token or an unknown token is unauthorized', () => {
    const { deps } = checker();
    const headers = [undefined, `Basic ${TOKEN}`, TOKEN, 'Bearer unknown', 'Bearer '];

    const results = headers.map((header) => authenticate(deps, header));

    expect(results).toEqual(headers.map(() => err(AGENT_API_ERROR.unauthorized)));
  });

  it('§8.2: a token over the length cap is refused before it is looked up', () => {
    const { deps, lookups } = checker();

    const tooLong = authenticate(deps, `Bearer ${'a'.repeat(MAX + 1)}`);
    const atCap = authenticate(deps, `Bearer ${'a'.repeat(MAX)}`);

    expect(tooLong).toEqual(err(AGENT_API_ERROR.unauthorized));
    expect(atCap).toEqual(err(AGENT_API_ERROR.unauthorized));
    expect(lookups).toEqual(['a'.repeat(MAX)]);
  });

  it('§8.2: characters outside base64url are no token and are not looked up', () => {
    const { deps, lookups } = checker();

    authenticate(deps, 'Bearer abc def');
    authenticate(deps, 'Bearer abc\u0000');

    expect(lookups).toEqual([]);
  });
});
