import { computed, inject, Injectable } from '@angular/core';
import type { FormatSettings } from '@taube-bot/shared/contracts';
import { getSystemTimeZone } from '@taube-bot/shared/util';
import { DeviceSettingsStore } from '../lib/device-settings.store';

/**
 * What the format functions of `@taube-bot/shared/util` need (spec §11.3, E74): the language and
 * formats of this device plus the server time zone, which "like the server" resolves to. Until
 * the server's time zone is a setting, it is the zone of this device.
 */
@Injectable({ providedIn: 'root' })
export class FormatSettingsStore {
  private readonly device = inject(DeviceSettingsStore);
  private readonly serverTimeZone = getSystemTimeZone();

  readonly settings = computed<FormatSettings>(() => {
    const { language, displayTimeZone, dateFormat, timeFormat, numberFormat } =
      this.device.settings();
    return {
      language,
      displayTimeZone,
      dateFormat,
      timeFormat,
      numberFormat,
      serverTimeZone: this.serverTimeZone,
    };
  });
}
