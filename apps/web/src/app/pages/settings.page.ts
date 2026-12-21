import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { DeviceSettings, PasskeySettings } from '@taube-bot/auth/web-feature/settings';
import { LanguageStore, type Theme, THEMES, ThemeStore } from '@taube-bot/settings/web-data-access';
import { type Language, LANGUAGES } from '@taube-bot/shared/contracts';
import { translateOptions } from '@taube-bot/shared/i18n';
import { SelectRow } from '@taube-bot/shared/ui';

/** Settings with the areas "This device" and "Server" (§11.3). Placeholder until T83. */
@Component({
  selector: 'ta-settings-page',
  imports: [SelectRow, TranslocoPipe, PasskeySettings, DeviceSettings],
  templateUrl: './settings.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SettingsPage {
  private readonly themeStore = inject(ThemeStore);
  private readonly languageStore = inject(LanguageStore);

  protected readonly themeOptions = translateOptions('settings.theme', THEMES);
  protected readonly theme = this.themeStore.theme;
  protected readonly languageOptions = translateOptions('settings.language', LANGUAGES);
  protected readonly language = this.languageStore.language;

  protected setTheme(theme: Theme): void {
    this.themeStore.setTheme(theme);
  }

  protected setLanguage(language: Language): void {
    this.languageStore.setLanguage(language);
  }
}
