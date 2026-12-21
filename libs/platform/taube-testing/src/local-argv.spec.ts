import { describe, expect, it } from 'bun:test';
import { AgentId, RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { followUpArgv, newSessionArgv, stopArgv, mainScope } from '@taube-bot/platform/taube';
import { localArgv } from './local-argv';

const PLACES = {
  taube: ['/bin/bun', '/pkg/cli.js'],
  workspace: '/tmp/ws',
  target: 'taube-bot-echo',
};
const AGENT = AgentId.parse('research');
const REQUEST = RequestId.parse('request-1');

describe('localArgv', () => {
  it('§13: a new dispatch goes to the test target without the session mode', () => {
    const argv = newSessionArgv({
      agentId: AGENT,
      target: { backend: 'codex' },
      requestId: REQUEST,
    });

    const local = localArgv(argv, PLACES);

    expect(local.slice(0, 4)).toEqual(['/bin/bun', '/pkg/cli.js', 'dispatch', 'taube-bot-echo']);
    expect(local).not.toContain('--session-mode');
    expect(local).not.toContain('workspace-write');
    expect(local).toContain('--installed-only');
    expect(local[local.indexOf('--cwd') + 1]).toBe('/tmp/ws');
    expect(local.slice(4)).toEqual(
      argv.slice(3, -2).map((arg) => (arg === '/workspace' ? '/tmp/ws' : arg)),
    );
  });

  it('§13: follow-ups and session commands keep the argv the server sent', () => {
    const session = TaubeSessionId.parse('session-1');
    const followUp = followUpArgv({ agentId: AGENT, sessionId: session, requestId: REQUEST });
    const stop = stopArgv(session, mainScope(AGENT));

    expect(localArgv(followUp, PLACES)).toEqual([...PLACES.taube, ...followUp.slice(1)]);
    expect(localArgv(stop, PLACES)).toEqual([...PLACES.taube, ...stop.slice(1)]);
  });

  it('§13: a command other than taube runs as it is', () => {
    expect(localArgv(['sh', '-c', 'true'], PLACES)).toEqual(['sh', '-c', 'true']);
  });
});
