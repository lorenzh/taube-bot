import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { DeviceRow } from './device-row';
import type { DeviceView } from './device-view';

/** The devices that hold a session (spec §11.4) and "Alle abmelden". Texts: `auth.devices.*`. */
@Component({
  selector: 'ta-device-list',
  imports: [DeviceRow, HlmButton, TranslocoPipe],
  templateUrl: './device-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceList {
  readonly devices = input.required<readonly DeviceView[]>();
  readonly busy = input(false);
  readonly signedOut = output<string>();
  readonly allSignedOut = output();
}
