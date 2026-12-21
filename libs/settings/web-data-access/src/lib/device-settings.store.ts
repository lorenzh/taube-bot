import { DOCUMENT } from '@angular/common';
import { inject, Injectable, signal } from '@angular/core';
import { DEVICE_SETTINGS_KEY } from './device-settings.constants';
import {
  type DeviceSettings,
  parseDeviceSettings,
  serializeDeviceSettings,
} from './device-settings';

/** The settings of this device in `localStorage` (§11.3); the stores of single settings use it. */
@Injectable({ providedIn: 'root' })
export class DeviceSettingsStore {
  private readonly storage = (inject(DOCUMENT).defaultView ?? window).localStorage;
  private readonly state = signal(parseDeviceSettings(this.storage.getItem(DEVICE_SETTINGS_KEY)));

  readonly settings = this.state.asReadonly();

  /**
   * Merges the change into what is stored now, not into the state this tab read at start, so a
   * change made in another tab survives. The state changes before the write, which can fail
   * (storage full or blocked) and then throws.
   */
  update(change: Partial<DeviceSettings>): void {
    const next = { ...parseDeviceSettings(this.storage.getItem(DEVICE_SETTINGS_KEY)), ...change };
    this.state.set(next);
    this.storage.setItem(DEVICE_SETTINGS_KEY, serializeDeviceSettings(next));
  }
}
