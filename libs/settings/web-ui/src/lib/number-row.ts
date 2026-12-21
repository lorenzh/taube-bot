import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmInput } from '@taube-bot/shared/helm/input';

let nextId = 0;

/**
 * A whole number in a range, e.g. the idle time in minutes. The value is sent when the field is
 * left or Enter is pressed (the browser's `change` event) and the number is whole and inside `min` and `max`; anything else
 * shows a hint and is not sent (no silent clamping). The keys `settings.numberRow.*` belong
 * to the Transloco scope `settings`.
 */
@Component({
  selector: 'ta-number-row',
  imports: [HlmInput, TranslocoPipe],
  host: { class: 'block' },
  templateUrl: './number-row.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NumberRow {
  readonly label = input.required<string>();
  readonly unit = input('');
  readonly description = input('');
  readonly value = input.required<number>();
  readonly min = input.required<number>();
  readonly max = input.required<number>();
  readonly disabled = input(false);
  /**
   * A counter the parent raises when it refused a committed number (e.g. a failed save): the
   * field then shows the stored value again instead of the refused one.
   */
  readonly refusals = input(0);
  /** The number the user entered and that is in range. */
  readonly committed = output<number>();

  /** What the field shows; follows `value` again whenever it changes or a refusal is counted. */
  protected readonly draft = linkedSignal(() => {
    this.refusals();
    return String(this.value());
  });
  private readonly asNumber = computed(() => parseWhole(this.draft()));
  protected readonly invalid = linkedSignal(() => {
    this.value();
    this.refusals();
    return false;
  });
  protected readonly inputId = `ta-number-${nextId++}`;
  protected readonly noteId = `${this.inputId}-note`;

  protected edit(event: Event): void {
    this.draft.set((event.target as HTMLInputElement).value);
    this.invalid.set(false);
  }

  protected commit(): void {
    const entered = this.asNumber();
    const inRange = entered !== undefined && entered >= this.min() && entered <= this.max();
    this.invalid.set(!inRange);
    if (inRange && entered !== this.value()) this.committed.emit(entered);
  }
}

/** `undefined` unless the text is a whole number: no decimals, no unit, no empty field. */
function parseWhole(text: string): number | undefined {
  const trimmed = text.trim();
  return /^\d{1,9}$/.test(trimmed) ? Number(trimmed) : undefined;
}
