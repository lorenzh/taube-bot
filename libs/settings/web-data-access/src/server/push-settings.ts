import { HttpClient } from '@angular/common/http';
import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { PUSH_PATH, PushStatus, type PushTopics } from '@taube-bot/push/contracts';
import { FormatPreferences } from '@taube-bot/shared/contracts';
import { getSystemTimeZone } from '@taube-bot/shared/util';
import { firstValueFrom, timeout } from 'rxjs';
import { DeviceSettingsStore } from '../lib/device-settings.store';

const WAIT_MS = 15000;

/** Synchronize only push preferences and formats, and only while this device is subscribed. */
@Injectable({ providedIn: 'root' })
export class PushSettings {
  private readonly sw = inject(SwPush, { optional: true });
  private readonly http = inject(HttpClient, { optional: true });
  private readonly device = inject(DeviceSettingsStore);
  private readonly subscription = signal<PushSubscription | null>(null);
  private pending = Promise.resolve();
  readonly enabled = signal(false);
  readonly busy = signal(false);
  readonly failed = signal(false);
  readonly status = signal<PushStatus | null>(null);
  readonly supported = this.sw?.isEnabled === true;
  readonly topics = this.device.settings;
  constructor() {
    if (!this.http) return;
    this.busy.set(true);
    void this.initialize().finally(() => this.busy.set(false));
    effect(() => {
      const sub = this.subscription();
      const current = this.device.settings();
      if (!sub) return;
      const formats = FormatPreferences.parse(current);
      if (formats.displayTimeZone === 'device') formats.displayTimeZone = getSystemTimeZone();
      const body = {
        endpoint: sub.endpoint,
        keys: sub.toJSON().keys,
        topics: current.pushTopics,
        formats,
      };
      untracked(() => this.enqueue(() => this.change('PUT', body)));
    });
  }
  private enqueue(action: () => Promise<void>) {
    this.busy.set(true);
    const task = this.pending.then(action).then(
      () => this.failed.set(false),
      () => this.failed.set(true),
    );
    this.pending = task;
    void task.then(() => {
      if (task === this.pending) this.busy.set(false);
    });
  }
  private async initialize() {
    try {
      await this.change('GET');
      if (!this.sw?.isEnabled) return;
      const sub = await firstValueFrom(this.sw.subscription.pipe(timeout(WAIT_MS)));
      this.enabled.set(!!sub);
      this.subscription.set(sub);
    } catch {
      this.failed.set(true);
    }
  }
  private async change(method: string, body?: unknown) {
    if (!this.http) return;
    const request = this.http.request(method, PUSH_PATH, { body, timeout: WAIT_MS });
    this.status.set(PushStatus.parse(await firstValueFrom(request)));
  }
  toggle(enable: boolean) {
    const status = this.status();
    const sw = this.sw;
    if (!status || !sw || this.busy()) return;
    this.busy.set(true);
    // Request permission in the click handler while user activation still holds.
    if (enable) {
      const pending = sw.requestSubscription({ serverPublicKey: status.publicKey });
      this.enqueue(async () => {
        const sub = await pending;
        this.subscription.set(sub);
        this.enabled.set(true);
      });
    } else {
      this.enqueue(async () => {
        const sub = this.subscription();
        if (!sub) return;
        await this.change('DELETE', { endpoint: sub.endpoint });
        await sw.unsubscribe();
        this.subscription.set(null);
        this.enabled.set(false);
      });
    }
  }
  setTopic(key: keyof PushTopics, value: boolean) {
    this.device.update({ pushTopics: { ...this.device.settings().pushTopics, [key]: value } });
  }
}
