import { PushSettingsSection } from './push-settings';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  AppInstallStore,
  DeviceSettingsStore,
  LanguageStore,
  type Theme,
  THEMES,
  ThemeStore,
} from '@taube-bot/settings/web-data-access';
import { FormatSettingsStore } from '@taube-bot/settings/web-data-access/formats';
import { SwitchRow } from '@taube-bot/settings/web-ui';
import {
  DATE_FORMATS,
  type DateFormat,
  type DisplayTimeZone,
  type Language,
  LANGUAGES,
  NUMBER_FORMATS,
  type NumberFormat,
  TIME_FORMATS,
  type TimeFormat,
} from '@taube-bot/shared/contracts';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { translateOptions } from '@taube-bot/shared/i18n';
import { SelectRow } from '@taube-bot/shared/ui';
import { formatDateTime, formatNumber, listTimeZones } from '@taube-bot/shared/util';
import { provideSettingsTexts } from '../i18n/settings-texts';
import { DATE_FORMAT_KEY, NUMBER_FORMAT_KEY, TIME_FORMAT_KEY } from '../lib/format-option-keys';

/** A number that shows the digit grouping and the decimal mark of every format. */
const EXAMPLE_NUMBER = 1234.5;

// `translateOptions` takes keys relative to the scope `settings`, unlike the `transloco` pipe.

/**
 * "This device" (spec §11.3): design, language and formats, and the chat options. Preferences
 * are stored in `localStorage` of this device only. Its texts are the scope `settings`.
 */
@Component({
  selector: 'ta-this-device-settings',
  imports: [HlmButton, PushSettingsSection, SelectRow, SwitchRow, TranslocoPipe],
  providers: [provideSettingsTexts()],
  templateUrl: './this-device-settings.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThisDeviceSettings {
  private readonly device = inject(DeviceSettingsStore);
  private readonly themeStore = inject(ThemeStore);
  private readonly languageStore = inject(LanguageStore);
  private readonly formats = inject(FormatSettingsStore);
  private readonly now = new Date();

  protected readonly appInstall = inject(AppInstallStore);
  protected readonly settings = this.device.settings;
  protected readonly themeOptions = translateOptions('theme', THEMES);
  protected readonly languageOptions = translateOptions('language', LANGUAGES);
  private readonly zoneKinds = translateOptions('timeZone', ['server', 'device']);
  protected readonly timeZoneOptions = computed(() => [
    ...this.zoneKinds().map((option): TimeZoneOption => option),
    ...listTimeZones().map((zone): TimeZoneOption => ({
      value: zone,
      label: zone,
      description: '',
    })),
  ]);
  protected readonly dateFormatOptions = translateOptions(
    'dateFormat',
    DATE_FORMATS,
    (value) => DATE_FORMAT_KEY[value],
  );
  protected readonly timeFormatOptions = translateOptions(
    'timeFormat',
    TIME_FORMATS,
    (value) => TIME_FORMAT_KEY[value],
  );
  protected readonly numberFormatOptions = translateOptions(
    'numberFormat',
    NUMBER_FORMATS,
    (value) => NUMBER_FORMAT_KEY[value],
  );
  /** The current date and a number in the chosen formats (spec §11.3). */
  protected readonly example = computed(() => ({
    date: formatDateTime(this.now, this.formats.settings()),
    number: formatNumber(EXAMPLE_NUMBER, this.formats.settings()),
  }));

  protected setTheme(theme: Theme): void {
    this.themeStore.setTheme(theme);
  }

  protected setLanguage(language: Language): void {
    this.languageStore.setLanguage(language);
  }

  protected setTimeZone(displayTimeZone: DisplayTimeZone): void {
    this.device.update({ displayTimeZone });
  }

  protected setDateFormat(dateFormat: DateFormat): void {
    this.device.update({ dateFormat });
  }

  protected setTimeFormat(timeFormat: TimeFormat): void {
    this.device.update({ timeFormat });
  }

  protected setNumberFormat(numberFormat: NumberFormat): void {
    this.device.update({ numberFormat });
  }

  protected setToolCallsCollapsed(toolCallsCollapsed: boolean): void {
    this.device.update({ toolCallsCollapsed });
  }

  protected setEnterSends(enterSends: boolean): void {
    this.device.update({ enterSends });
  }
}

interface TimeZoneOption {
  readonly value: string;
  readonly label: string;
  readonly description: string;
}
