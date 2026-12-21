import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

/**
 * A setting that is on or off (E75: switches only for on and off): label, a short explanation
 * and a native checkbox with the role `switch`.
 */
@Component({
  selector: 'ta-switch-row',
  host: { class: 'block' },
  templateUrl: './switch-row.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwitchRow {
  readonly label = input.required<string>();
  readonly description = input('');
  readonly disabled = input(false);
  readonly checked = model.required<boolean>();

  protected toggle(event: Event): void {
    this.checked.set((event.target as HTMLInputElement).checked);
  }
}
