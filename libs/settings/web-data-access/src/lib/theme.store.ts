import { DOCUMENT } from '@angular/common';
import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { DARK_CLASS, DARK_SCHEME_QUERY } from './device-settings.constants';
import { DeviceSettingsStore } from './device-settings.store';
import { isDark, type Theme } from './device-theme';

/**
 * Design of this device (§11.3). The script `theme-init.js` applies the stored design
 * before Angular starts; this store keeps `<html>` in step afterwards.
 */
@Injectable({ providedIn: 'root' })
export class ThemeStore {
  private readonly document = inject(DOCUMENT);
  private readonly settings = inject(DeviceSettingsStore);
  private readonly colorScheme = (this.document.defaultView ?? window).matchMedia(
    DARK_SCHEME_QUERY,
  );
  private readonly deviceIsDark = signal(this.colorScheme.matches);

  readonly theme = computed(() => this.settings.settings().theme);
  readonly dark = computed(() => isDark(this.theme(), this.deviceIsDark()));

  constructor() {
    const onSchemeChange = () => this.deviceIsDark.set(this.colorScheme.matches);
    this.colorScheme.addEventListener('change', onSchemeChange);
    inject(DestroyRef).onDestroy(() =>
      this.colorScheme.removeEventListener('change', onSchemeChange),
    );
    const themeColor = this.document.querySelector('meta[name="theme-color"]');
    effect(() => {
      this.document.documentElement.classList.toggle(DARK_CLASS, this.dark());
      themeColor?.setAttribute('content', this.dark() ? '#0a0a0a' : '#ffffff');
    });
  }

  setTheme(theme: Theme): void {
    this.settings.update({ theme });
  }
}
