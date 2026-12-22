import { describe, expect, it } from 'bun:test';
import { ensureDesktop, parseUid, type EnsureDeps } from './ensure';

const SETTINGS = { geometry: { width: 1280, height: 800 }, idleMinutes: 10 };

function deps(overrides: Partial<EnsureDeps> = {}) {
  const spawned: string[][] = [];
  let up = false;
  const value: EnsureDeps = {
    identity: () => ({ uid: 0, env: { CLAUDE_CODE_OAUTH_TOKEN: 'synthetic' }, desktopUid: 1500 }),
    probe: async () => up,
    checkUserSwitch: async () => undefined,
    spawn: (argv) => {
      spawned.push([...argv]);
      up = true;
      return { exited: new Promise(() => undefined) };
    },
    sleep: () => Bun.sleep(1),
    timeoutMs: 200,
    ...overrides,
  };
  return { value, spawned };
}

describe('ensureDesktop', () => {
  it('does nothing when the supervisor already answers', async () => {
    const { value, spawned } = deps({ probe: async () => true });
    await ensureDesktop(SETTINGS, value);
    expect(spawned).toEqual([]);
  });

  it('starts the supervisor as the desktop user and waits for its sockets', async () => {
    const { value, spawned } = deps();
    await ensureDesktop(SETTINGS, value);
    expect(spawned).toHaveLength(1);
    expect(spawned[0]?.slice(0, 2)).toEqual(['setpriv', '--reuid=taube-desktop']);
  });

  it('fails closed with desktop.user-switch-failed when root may not switch users', async () => {
    const { value, spawned } = deps({
      checkUserSwitch: async () => 'setpriv: setresgid failed: Operation not permitted',
    });
    await expect(ensureDesktop(SETTINGS, value)).rejects.toThrow('desktop.user-switch-failed');
    expect(spawned).toEqual([]);
  });

  it('keeps waiting when another starter holds the lock', async () => {
    let calls = 0;
    const { value } = deps({
      probe: async () => ++calls > 3,
      spawn: () => ({ exited: Promise.resolve(75) }),
    });
    await ensureDesktop(SETTINGS, value);
  });

  it('reports a supervisor that exits early', async () => {
    const { value } = deps({ spawn: () => ({ exited: Promise.resolve(1) }) });
    await expect(ensureDesktop(SETTINGS, value)).rejects.toThrow('desktop.start-failed');
  });

  it('gives up after the start timeout', async () => {
    const { value } = deps({ spawn: () => ({ exited: new Promise(() => undefined) }) });
    await expect(ensureDesktop(SETTINGS, value)).rejects.toThrow('desktop.start-timeout');
  });
});

describe('parseUid', () => {
  it('reads the UID of a user from /etc/passwd', () => {
    const passwd =
      'root:x:0:0:root:/root:/bin/bash\ntaube-desktop:x:1500:1500::/home/taube-desktop:/usr/sbin/nologin\n';
    expect(parseUid(passwd, 'taube-desktop')).toBe(1500);
    expect(parseUid(passwd, 'nobody')).toBeUndefined();
  });
});
