import type { SelectOption } from './select-option';

/** Options whose label or explanation contains the query, ignoring case and outer spaces. */
export function filterOptions<T extends string>(
  options: readonly SelectOption<T>[],
  query: string,
): readonly SelectOption<T>[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return options;
  return options.filter(
    ({ label, description }) =>
      label.toLowerCase().includes(needle) || description.toLowerCase().includes(needle),
  );
}
