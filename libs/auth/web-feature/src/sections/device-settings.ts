import { ChangeDetectionStrategy, Component, computed, inject, OnInit } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { DevicesStore } from '@taube-bot/auth/web-data-access';
import { DeviceList, type DeviceView } from '@taube-bot/auth/web-ui';
import { ErrorMessagePipe } from '@taube-bot/shared/i18n';
import { formatRelative } from '@taube-bot/shared/util';
import { provideAuthTexts } from '../i18n/auth-texts';
import { injectFormatSettings } from '../lib/format-settings';
import { describeUserAgent } from '../lib/user-agent';

/** The device list in the settings (spec §11.4): who is signed in, sign out one or all. */
@Component({
  selector: 'ta-device-settings',
  imports: [DeviceList, TranslocoPipe, ErrorMessagePipe],
  providers: [provideAuthTexts()],
  templateUrl: './device-settings.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceSettings implements OnInit {
  protected readonly store = inject(DevicesStore);
  private readonly format = injectFormatSettings();

  protected readonly views = computed<readonly DeviceView[]>(() =>
    this.store.devices().map((device) => ({
      id: device.id,
      ...describeUserAgent(device.userAgent),
      passkeyName: device.passkeyName,
      lastActiveLabel: formatRelative(device.lastActiveAt, this.format()),
      current: device.current,
    })),
  );

  ngOnInit(): void {
    void this.store.load();
  }

  protected signOut(id: string): void {
    void this.store.signOut(id);
  }

  protected signOutAll(): void {
    void this.store.signOutAll();
  }
}
