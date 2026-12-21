import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { PasskeyRow } from './passkey-row';
import type { PasskeyView } from './passkey-view';

export interface PasskeyRename {
  readonly id: string;
  readonly name: string;
}

/** The passkeys of the owner (spec §11.4), one row each. */
@Component({
  selector: 'ta-passkey-list',
  imports: [PasskeyRow],
  template: `
    <div role="list" class="bg-card text-card-foreground mx-4 divide-y rounded-xl border">
      @for (passkey of passkeys(); track passkey.id) {
        <ta-passkey-row
          [passkey]="passkey"
          [removable]="removable()"
          [busy]="busy()"
          (renamed)="renamed.emit({ id: passkey.id, name: $event })"
          (removed)="removed.emit(passkey.id)"
        />
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasskeyList {
  readonly passkeys = input.required<readonly PasskeyView[]>();
  /** False for the last passkey. */
  readonly removable = input(false);
  readonly busy = input(false);
  readonly renamed = output<PasskeyRename>();
  readonly removed = output<string>();
}
