import { DOCUMENT } from '@angular/common';
import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { DARK_CLASS, DARK_SCHEME_QUERY, DEVICE_SETTINGS_KEY } from './device-settings.constants';
import { isDark, parseTheme, serializeTheme, type Theme } from './device-theme';

/**
 * Design of this device (§11.3). The inline script in index.html applies the stored design
 * before Angular starts; this store keeps `<html>` in step afterwards.
 */
@Injectable({ providedIn: 'root' })
export class ThemeStore {
  private readonly document = inject(DOCUMENT);
  private readonly window = this.document.defaultView ?? window;
  private readonly storage = this.window.localStorage;
  private readonly colorScheme = this.window.matchMedia(DARK_SCHEME_QUERY);
  private readonly deviceIsDark = signal(this.colorScheme.matches);
  private readonly state = signal(parseTheme(this.storage.getItem(DEVICE_SETTINGS_KEY)));

  readonly theme = this.state.asReadonly();
  readonly dark = computed(() => isDark(this.state(), this.deviceIsDark()));

  constructor() {
    const onSchemeChange = () => this.deviceIsDark.set(this.colorScheme.matches);
    this.colorScheme.addEventListener('change', onSchemeChange);
    inject(DestroyRef).onDestroy(() =>
      this.colorScheme.removeEventListener('change', onSchemeChange),
    );
    effect(() => this.document.documentElement.classList.toggle(DARK_CLASS, this.dark()));
  }

  setTheme(theme: Theme): void {
    this.state.set(theme);
    this.storage.setItem(DEVICE_SETTINGS_KEY, serializeTheme(theme));
  }
}
