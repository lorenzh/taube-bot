import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChatStore, LiveApi } from '@taube-bot/chat/web-data-access';
import { LiveStore } from './live-store';

const target = { id: 'writer', startId: 42 };

async function setup() {
  const agent = signal({ id: target.id });
  const stop = vi.fn<LiveApi['stop']>();
  const status = vi
    .fn()
    .mockResolvedValue({ authorized: true, running: true, startId: target.startId });
  TestBed.configureTestingModule({
    providers: [
      LiveStore,
      { provide: ChatStore, useValue: { agent, runningRequestId: () => null } },
      {
        provide: LiveApi,
        useValue: { stop, status, settings: async () => ({}), activity: async () => null },
      },
    ],
  });
  const store = TestBed.inject(LiveStore);
  store.toggle(true);
  await vi.waitFor(() => expect(store.phase()).toBe('ready'));
  return { agent, stop, store, status };
}
describe('container stop', () => {
  it('distinguishes an unconfirmed Docker stop from success after polling', async () => {
    const { store, status, stop } = await setup();
    status.mockResolvedValue({
      authorized: true,
      running: false,
      startId: null,
      stopState: 'failed',
    });
    stop.mockResolvedValue('failed');
    await store.stop(target);
    await vi.waitFor(() => expect(store.phase()).toBe('unconfirmed'));
  });
  it('ignores a stale confirmation when the start or agent changes', async () => {
    const { agent, store, stop } = await setup();
    expect(await store.stop({ ...target, startId: 41 })).toBe('changed');
    agent.set({ id: 'another' });
    expect(await store.stop(target)).toBe('changed');
    expect(stop).not.toHaveBeenCalled();
  });
  it('aborts on agent reset, ignores late success and prevents duplicate stops', async () => {
    const { store, stop } = await setup();
    let complete!: () => void;
    stop.mockReturnValue(
      new Promise((resolve) => {
        complete = () => resolve('stopped');
      }),
    );
    const request = store.stop(target);
    expect(store.busy()).toBe(true);
    await store.stop(target);
    expect(stop).toHaveBeenCalledOnce();
    store.reset();
    expect(stop.mock.calls[0]?.[2].aborted).toBe(true);
    complete();
    await request;
    expect(store.phase()).toBe('loading');
    expect(store.busy()).toBe(false);
  });
});
