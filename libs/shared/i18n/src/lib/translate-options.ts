import { computed, type Signal } from '@angular/core';
import { translateSignal } from '@jsverse/transloco';

/** Label and description. */
const TEXTS_PER_OPTION = 2;

/** A fixed value with its translated name and explanation, as `SelectOption` of `@taube-bot/shared/ui` takes it. */
export interface TranslatedOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly description: string;
}

/**
 * Translated options for fixed values (E75), from the keys `<prefix>.<key>.label` and
 * `<prefix>.<key>.description`, where `<key>` is the value, or `keyOf(value)` for a value that
 * cannot be a key (`dd.MM.yyyy` holds dots). They follow a switch of the language. Call it in
 * an injection context, e.g. in a field initializer of a component.
 */
export function translateOptions<T extends string>(
  prefix: string,
  values: readonly T[],
  keyOf: (value: T) => string = (value) => value,
): Signal<readonly TranslatedOption<T>[]> {
  const keys = values.flatMap((value) => [
    `${prefix}.${keyOf(value)}.label`,
    `${prefix}.${keyOf(value)}.description`,
  ]);
  const texts = translateSignal(keys);
  return computed(() => {
    const translated = texts();
    return values.map((value, index) => ({
      value,
      label: translated[TEXTS_PER_OPTION * index] ?? '',
      description: translated[TEXTS_PER_OPTION * index + 1] ?? '',
    }));
  });
}
