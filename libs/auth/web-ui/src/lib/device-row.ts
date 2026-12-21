import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@taube-bot/shared/helm/button';
import type { DeviceView } from './device-view';

/** One signed-in device with its "Abmelden" button (spec §11.4). Texts: `auth.devices.*`. */
@Component({
  selector: 'ta-device-row',
  imports: [HlmButton, TranslocoPipe],
  templateUrl: './device-row.html',
  host: {
    role: 'listitem',
    class: 'flex items-center gap-3 px-4 py-3',
    'data-testid': 'device',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceRow {
  readonly device = input.required<DeviceView>();
  readonly busy = input(false);
  readonly signedOut = output();
}
