import { LiveApi } from './live';

const draft = {
  terminal: true,
  desktop: true,
  browser: false,
  computer: true,
  takeover: true,
  resolution: '1280x800',
  idleMinutes: 10,
};

function setup(authorized: boolean) {
  const api = new LiveApi();
  const controller = new AbortController();
  const status = vi
    .spyOn(api, 'status')
    .mockResolvedValue({ authorized, running: false, startId: null });
  const unlock = vi.spyOn(api, 'unlock').mockResolvedValue(undefined);
  const send = vi.fn().mockResolvedValue({ ok: true, json: async () => draft });
  vi.stubGlobal('fetch', send);
  return { api, controller, status, unlock, send };
}

describe('live workspace preferences', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('reads preferences without prompting and skips verification on a fresh save', async () => {
    const { api, controller, status, unlock, send } = setup(true);
    await api.settings('writer', controller.signal);
    expect(status).not.toHaveBeenCalled();
    await api.settings('writer', controller.signal, draft);
    expect(status).toHaveBeenCalledWith('writer', controller.signal);
    expect(unlock).not.toHaveBeenCalled();
    expect(send).toHaveBeenLastCalledWith(
      '/api/live/writer/settings',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify(draft) }),
    );
  });
  it('waits for passkey verification before writing', async () => {
    const { api, controller, unlock, send } = setup(false);
    unlock.mockImplementation(async () => {
      expect(send).not.toHaveBeenCalled();
    });
    await api.settings('writer', controller.signal, draft);
    expect(unlock).toHaveBeenCalledWith(controller.signal);
    expect(send).toHaveBeenCalledOnce();
  });
  it('never saves after a cancelled prompt', async () => {
    const { api, controller, unlock, send } = setup(false);
    unlock.mockRejectedValue(new Error('cancelled'));
    await expect(api.settings('writer', controller.signal, draft)).rejects.toThrow('cancelled');
    expect(send).not.toHaveBeenCalled();
  });
  it('drops a pending save when the owner leaves the agent settings', async () => {
    const { api, controller, unlock, send } = setup(false);
    unlock.mockImplementation(async () => controller.abort());
    await expect(api.settings('writer', controller.signal, draft)).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });
});

describe('stopping an agent container', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('posts the selected start id and only accepts a 204 as stopped', async () => {
    const {
      api,
      send,
      controller: { signal },
    } = setup(true);
    send.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await api.stop('writer', 42, signal)).toBe('stopped');
    expect(send).toHaveBeenCalledWith(
      '/api/live/writer/stop',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ startId: 42 }), signal }),
    );
    send.mockResolvedValueOnce(new Response(null, { status: 200 }));
    expect(await api.stop('writer', 42, signal)).toBe('failed');
  });
  it.each([
    [409, 'busy', 'busy'],
    [409, 'changed', 'changed'],
    [409, 'unexpected', 'failed'],
    [403, '', 'locked'],
    [503, 'busy', 'failed'],
  ] as const)('maps %s %s to %s', async (status, error, result) => {
    const { api, send, controller } = setup(true);
    send.mockResolvedValueOnce(Response.json({ error }, { status }));
    expect(await api.stop('writer', 42, controller.signal)).toBe(result);
  });
});
