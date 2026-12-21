import { TestBed } from '@angular/core/testing';
import type { ServerSettingsChange } from '@taube-bot/settings/contracts';
import { err, ok } from '@taube-bot/shared/contracts';
import { ServerSettingsApi, type SettingsResult } from './server-settings.api';
import { ServerSettingsStore } from './server-settings.store';
import { GIB, view } from './server-settings.test-support';

interface Call {
  readonly change?: ServerSettingsChange;
  readonly answer: (result: SettingsResult) => void;
}

/** An API that answers when the test says so, to show answers that arrive late or out of order. */
function setup() {
  const loads: Call[] = [];
  const saves: Call[] = [];
  const api: Pick<ServerSettingsApi, 'load' | 'save'> = {
    load: () => new Promise((answer) => loads.push({ answer })),
    save: (change) => new Promise((answer) => saves.push({ change, answer })),
  };
  TestBed.configureTestingModule({ providers: [{ provide: ServerSettingsApi, useValue: api }] });
  return { store: TestBed.inject(ServerSettingsStore), loads, saves };
}

async function loaded(settings = view()) {
  const setupResult = setup();
  const loading = setupResult.store.load();
  setupResult.loads[0]?.answer(ok(settings));
  await loading;
  setupResult.store.setConnected(true);
  return setupResult;
}

describe('ServerSettingsStore', () => {
  it('E73: is read-only until the device is connected, and while nothing is loaded', async () => {
    const { store } = setup();
    store.setConnected(true);
    expect(store.editable()).toBe(false);
  });

  it('E73: without a connection the loaded values stay readable but not editable', async () => {
    const { store } = await loaded();
    expect(store.editable()).toBe(true);

    store.setConnected(false);

    expect(store.settings()?.idleMinutes).toBe(20);
    expect(store.editable()).toBe(false);
  });

  it('E73: a settings.changed event of another device replaces the values; an older one does not', async () => {
    const { store } = await loaded(view({ revision: 3 }));

    store.applyChanged({ ...view({ idleMinutes: 60, revision: 4 }).settings });
    store.applyChanged({ ...view({ idleMinutes: 30, revision: 2 }).settings });

    expect(store.settings()?.idleMinutes).toBe(60);
    expect(store.view()?.host).not.toBeNull();
  });

  it('E73: a slow load that arrives after a newer event does not put the old values back', async () => {
    const { store, loads } = setup();
    const loading = store.load();
    store.applyChanged(view({ idleMinutes: 60, revision: 2 }).settings);
    loads[0]?.answer(ok(view({ idleMinutes: 20, revision: 1 })));
    await loading;

    expect(store.settings()?.idleMinutes).toBe(60);
    expect(store.memTotalBytes()).not.toBeNull();
  });

  it('§11.3: a saved change shows the answer of the server and clears an earlier failure', async () => {
    const { store, saves } = await loaded();

    const saving = store.save({ idleMinutes: 45 });
    expect(store.saving()).toBe(true);
    saves[0]?.answer(ok(view({ idleMinutes: 45, revision: 1 })));

    expect(await saving).toBe(true);
    expect(store.saving()).toBe(false);
    expect(store.settings()).toMatchObject({ idleMinutes: 45, revision: 1 });
    expect(store.failure()).toBeNull();
  });

  it('§8.4, E72: a memory over the budget is refused before any request, and names the largest value', async () => {
    const { store, saves } = await loaded();

    expect(await store.save({ memoryPerContainerMib: 3584 })).toBe(false);

    expect(saves).toHaveLength(0);
    expect(store.failure()).toBe('runtime.memory-over-budget');
    expect(store.refusals()).toBe(1);
    // 8 GB host: budget 6 GiB; two containers get 3 GiB each at most.
    expect(store.largestMemoryMib()).toBe(3072);
    expect(store.memTotalBytes()).toBeGreaterThan(7 * GIB);
  });

  it('§8.4, E72: the largest memory grows when fewer containers run: 3.5 GiB fits with one', async () => {
    const { store, saves } = await loaded(view({ maxRunning: 1, revision: 1 }));

    expect(store.largestMemoryMib()).toBe(6144);
    const saving = store.save({ memoryPerContainerMib: 3584 });
    saves[0]?.answer(ok(view({ maxRunning: 1, memoryPerContainerMib: 3584, revision: 2 })));

    expect(await saving).toBe(true);
  });

  it('§8.4: without the host memory the server decides; its refusal is shown', async () => {
    const { store, saves } = await loaded(view({}, null));

    const saving = store.save({ maxRunning: 3 });
    saves[0]?.answer(err('settings.host-unavailable'));

    expect(await saving).toBe(false);
    expect(store.failure()).toBe('settings.host-unavailable');
    expect(store.refusals()).toBe(1);
    expect(store.largestMemoryMib()).toBeNull();
  });

  it('keeps the old values and shows the code when a load fails', async () => {
    const { store, loads } = await loaded(view({ idleMinutes: 45, revision: 1 }));

    const loading = store.load();
    loads[1]?.answer(err('settings-client.network'));
    await loading;

    expect(store.settings()?.idleMinutes).toBe(45);
    expect(store.failure()).toBe('settings-client.network');
    expect(store.loading()).toBe(false);
  });

  it('two changes at once are both sent, and the page stays busy until both are answered', async () => {
    const { store, saves } = await loaded();

    const first = store.save({ idleMinutes: 45 });
    const second = store.save({ idleMinutes: 90 });
    saves[0]?.answer(ok(view({ idleMinutes: 45, revision: 1 })));
    await first;
    expect(store.saving()).toBe(true);
    saves[1]?.answer(ok(view({ idleMinutes: 90, revision: 2 })));
    await second;

    expect(saves).toHaveLength(2);
    expect(store.saving()).toBe(false);
    expect(store.settings()?.idleMinutes).toBe(90);
  });
});
