import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import { HlmInput } from '@taube-bot/shared/helm/input';
import { HlmSheetImports } from '@taube-bot/shared/helm/sheet';
import { filterOptions } from './filter-options';
import type { SelectOption } from './select-option';
import { MAX_OPTIONS_WITHOUT_SEARCH } from './select-row.constants';

/**
 * A choice from fixed values (E75): a row with label, current value and `›`.
 * A tap opens a bottom sheet with the options; a choice applies at once and closes it.
 */
@Component({
  selector: 'ta-select-row',
  imports: [HlmSheetImports, HlmInput],
  templateUrl: './select-row.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectRow<T extends string> {
  readonly label = input.required<string>();
  readonly options = input.required<readonly SelectOption<T>[]>();
  readonly value = model.required<T>();
  /** Label and placeholder of the search field of long lists. */
  readonly searchLabel = input('Suchen');
  /** Accessible name of the sheet's close button. */
  readonly closeLabel = input('Schließen');

  protected readonly query = signal('');
  protected readonly currentLabel = computed(
    () => this.options().find((option) => option.value === this.value())?.label ?? '',
  );
  protected readonly searchable = computed(
    () => this.options().length > MAX_OPTIONS_WITHOUT_SEARCH,
  );
  protected readonly shownOptions = computed(() => filterOptions(this.options(), this.query()));

  protected choose(value: T): void {
    this.value.set(value);
  }

  protected search(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected resetSearch(): void {
    this.query.set('');
  }
}
