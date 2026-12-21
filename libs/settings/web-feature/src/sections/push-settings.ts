import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { PushSettings } from '@taube-bot/settings/web-data-access/server';
import { SwitchRow } from '@taube-bot/settings/web-ui';

@Component({
  selector: 'ta-push-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchRow, TranslocoPipe],
  templateUrl: './push-settings.html',
})
export class PushSettingsSection {
  protected readonly push = inject(PushSettings);
  protected readonly rows = [
    { key: 'finished', label: 'settings.push.finished' },
    { key: 'routines', label: 'settings.push.routines' },
    { key: 'approvals', label: 'settings.push.approvals' },
    { key: 'errors', label: 'settings.push.errors' },
    { key: 'logins', label: 'settings.push.logins' },
  ] as const;
}
