import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideChevronRight,
  lucideKeyRound,
  lucideCalendarClock,
  lucideVault,
  lucideHistory,
  lucideBrain,
  lucideBookOpen,
  lucidePuzzle,
} from '@ng-icons/lucide';
import { GlobalEditor } from '@taube-bot/chat/web-feature';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe, translateSignal } from '@jsverse/transloco';
import { DeviceSettings, PasskeySettings } from '@taube-bot/auth/web-feature/settings';
import { AreaTabs, type SettingsArea } from '@taube-bot/settings/web-ui';
import {
  provideSettingsTexts,
  ServerSettings,
  ThisDeviceSettings,
} from '@taube-bot/settings/web-feature';

type AreaId = 'device' | 'server';

const AREA_IDS: readonly AreaId[] = ['device', 'server'];

/**
 * Settings with the areas "This device" and "Server" (spec §11.3, E73, E75). The area is the
 * query parameter `area`, so a link opens one and the back button leaves it; anything else shows
 * "This device". The account sections (logins and devices) apply to all devices and sit under
 * "Server".
 */
@Component({
  selector: 'ta-settings-page',
  imports: [
    AreaTabs,
    NgIcon,
    GlobalEditor,
    RouterLink,
    DeviceSettings,
    PasskeySettings,
    ServerSettings,
    ThisDeviceSettings,
    TranslocoPipe,
  ],
  providers: [
    provideSettingsTexts(),
    provideIcons({
      lucideChevronRight,
      lucideKeyRound,
      lucideCalendarClock,
      lucideVault,
      lucideHistory,
      lucideBrain,
      lucideBookOpen,
      lucidePuzzle,
    }),
  ],
  templateUrl: './settings.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SettingsPage {
  protected readonly sections = [
    { path: '/memory', label: 'settings.memories', icon: 'lucideBookOpen' },
    { path: '/memory/settings', label: 'settings.context', icon: 'lucideBrain' },
    { path: '/skills', label: 'settings.skills', icon: 'lucidePuzzle' },
    { path: '/logins', label: 'settings.logins', icon: 'lucideKeyRound' },
    { path: '/routines', label: 'settings.routines', icon: 'lucideCalendarClock' },
    { path: '/vault', label: 'settings.vault', icon: 'lucideVault' },
    { path: '/audit', label: 'settings.audit', icon: 'lucideHistory' },
  ] as const;
  private readonly router = inject(Router);

  /** The query parameter `area`, bound by the router. */
  readonly area = input<string | undefined>();

  protected readonly active = computed<AreaId>(() => {
    const requested = this.area();
    return AREA_IDS.find((id) => id === requested) ?? 'device';
  });
  private readonly areaTexts = translateSignal(['areas.device', 'areas.server']); // relative to the scope, unlike the pipe
  protected readonly areas = computed<readonly SettingsArea<AreaId>[]>(() => {
    const [device = '', server = ''] = this.areaTexts();
    return [
      { id: 'device', label: device },
      { id: 'server', label: server },
    ];
  });

  protected select(area: AreaId): void {
    void this.router.navigate([], { queryParams: { area }, replaceUrl: true });
  }
}
