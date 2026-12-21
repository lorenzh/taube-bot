import { DOCUMENT } from '@angular/common';
import { computed, inject, Injectable } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import type { Language } from '@taube-bot/shared/contracts';
import { DeviceSettingsStore } from './device-settings.store';

/**
 * Language of the interface on this device (§11.3). The inline script in index.html sets
 * `<html lang>` before Angular starts; this store switches Transloco and keeps `<html lang>`
 * in step. A switch applies at once, without a reload.
 */
@Injectable({ providedIn: 'root' })
export class LanguageStore {
  private readonly document = inject(DOCUMENT);
  private readonly settings = inject(DeviceSettingsStore);
  private readonly transloco = inject(TranslocoService);

  readonly language = computed(() => this.settings.settings().language);

  constructor() {
    this.apply(this.language());
  }

  /** Applies the language first, so texts and `<html lang>` follow it even if storing fails. */
  setLanguage(language: Language): void {
    this.apply(language);
    this.settings.update({ language });
  }

  private apply(language: Language): void {
    this.transloco.setActiveLang(language);
    this.document.documentElement.lang = language;
  }
}
