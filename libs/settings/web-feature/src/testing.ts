// Helpers of the specs in this library; not exported from the index.
import type { Provider } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import type { ServerSettingsView } from '@taube-bot/settings/contracts';
import {
  SETTINGS_LIVE_TEST_HOOKS,
  SETTINGS_SESSION_CHECK,
  ServerSettingsApi,
} from '@taube-bot/settings/web-data-access/server';
import { provideI18n } from '@taube-bot/shared/i18n';

const GIB = 1024 ** 3;
const STREAM = '6f1c2d3e-4a5b-4c6d-8e7f-8091a2b3c4d5';

/** An 8 GB host: Docker reports a little less than the installed RAM (spec §8.4). */
export const HOST_BYTES = Math.floor(7.6 * GIB);

export function serverView(
  settings: Partial<ServerSettingsView['settings']> = {},
  host: ServerSettingsView['host'] = { memTotalBytes: HOST_BYTES },
): ServerSettingsView {
  return {
    settings: {
      idleMinutes: 20,
      maxRunning: 2,
      memoryPerContainerMib: 3072,
      revision: 0,
      updatedAt: null,
      ...settings,
    },
    host,
  };
}

/** The socket of the live connection, which a spec drives by hand. */
export class FakeSocket {
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  constructor(readonly url: string) {}
  close(): void {
    this.onclose?.(new CloseEvent('close', { code: 1000 }));
  }
  receive(message: unknown): void {
    this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(message) }));
  }
  /** The server greets the device: the connection counts as open. */
  greet(): void {
    this.receive({ kind: 'hello', stream: STREAM, seq: 0 });
  }
  /** A `settings.changed` event of another device. */
  changed(seq: number, view: ServerSettingsView): void {
    this.receive({ kind: 'event', seq, type: 'settings.changed', payload: view.settings });
  }
}

/** What a spec fakes of the settings API. */
export interface ServerFakes {
  readonly api: Pick<ServerSettingsApi, 'load' | 'save'>;
  readonly sockets: FakeSocket[];
}

export function serverProviders(fakes: ServerFakes): Provider[] {
  return [
    provideI18n(),
    { provide: ServerSettingsApi, useValue: fakes.api },
    { provide: SETTINGS_SESSION_CHECK, useValue: () => Promise.resolve(true) },
    {
      provide: SETTINGS_LIVE_TEST_HOOKS,
      useValue: {
        timers: { set: () => 1, clear: () => undefined },
        createSocket: (url: string) => {
          const socket = new FakeSocket(url);
          fakes.sockets.push(socket);
          return socket;
        },
      },
    },
  ];
}

/** Text of an element found by its `data-testid`. */
export function byTestId(root: HTMLElement, id: string): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
}

/**
 * Waits until the texts of the `settings` scope are in the view. They come through a dynamic
 * import, which `whenStable` does not wait for; a text that has not arrived renders as an
 * empty string, and the heading is the first of them.
 */
export async function untilTextsLoaded(fixture: ComponentFixture<unknown>): Promise<void> {
  const element = fixture.nativeElement as HTMLElement;
  await vi.waitFor(async () => {
    await fixture.whenStable();
    expect(element.querySelector('h3')?.textContent?.trim()).toBeTruthy();
  });
}
