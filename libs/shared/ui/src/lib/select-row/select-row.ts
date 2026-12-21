import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideX } from '@ng-icons/lucide';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { HlmInput } from '@taube-bot/shared/helm/input';
import { HlmSheetImports } from '@taube-bot/shared/helm/sheet';
import { filterOptions } from './filter-options';
import type { SelectOption } from './select-option';
import { MAX_OPTIONS_WITHOUT_SEARCH } from './select-row.constants';

/**
 * A choice from fixed values (E75): a row with label, current value and `›`.
 * A tap opens a bottom sheet with the options; a choice applies at once and closes it.
 * Any lazy route that uses it must provide `provideSpartanHlm()` (`@taube-bot/shared/helm/utils/overlay`).
 * Its own texts come from the keys `selectRow.*` of `@taube-bot/shared/i18n`.
 */
@Component({
  selector: 'ta-select-row',
  imports: [HlmSheetImports, HlmInput, HlmButton, NgIcon, TranslocoPipe],
  providers: [provideIcons({ lucideX })],
  templateUrl: './select-row.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectRow<T extends string> {
  readonly label = input.required<string>();
  readonly options = input.required<readonly SelectOption<T>[]>();
  /**
   * The value the row shows. The row never changes it itself: a choice is only announced with
   * `valueChange`, so a parent that refuses it (e.g. a failed save) keeps the old value on screen.
   */
  readonly value = input.required<T>();
  readonly valueChange = output<T>();
  /** Shows the value but opens no sheet, e.g. for settings that are read-only offline (E73). */
  readonly disabled = input(false);

  protected readonly query = signal('');
  protected readonly currentLabel = computed(
    () => this.options().find((option) => option.value === this.value())?.label ?? '',
  );
  protected readonly searchable = computed(
    () => this.options().length > MAX_OPTIONS_WITHOUT_SEARCH,
  );
  protected readonly shownOptions = computed(() => filterOptions(this.options(), this.query()));

  protected choose(value: T): void {
    this.valueChange.emit(value);
  }

  protected search(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected resetSearch(): void {
    this.query.set('');
  }
}
