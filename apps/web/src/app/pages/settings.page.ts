import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { type Theme, ThemeStore } from '@taube-bot/settings/web-data-access';
import { type SelectOption, SelectRow } from '@taube-bot/shared/ui';

const THEME_OPTIONS: readonly SelectOption<Theme>[] = [
  { value: 'system', label: 'System', description: 'Folgt der Einstellung dieses Geräts' },
  { value: 'light', label: 'Hell', description: 'Immer helle Farben' },
  { value: 'dark', label: 'Dunkel', description: 'Immer dunkle Farben' },
];

/** Settings with the areas "Dieses Gerät" and "Server" (§11.3). Placeholder until T83. */
@Component({
  selector: 'ta-settings-page',
  imports: [SelectRow],
  templateUrl: './settings.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SettingsPage {
  private readonly themeStore = inject(ThemeStore);

  protected readonly themeOptions = THEME_OPTIONS;
  protected readonly theme = this.themeStore.theme;

  protected setTheme(theme: Theme): void {
    this.themeStore.setTheme(theme);
  }
}
