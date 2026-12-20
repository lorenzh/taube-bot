// Intl formatters are costly to build; lists format many values with few settings.
const cache = new Map<string, unknown>();

/** Returns the formatter built for the same key, or builds and keeps a new one. */
export function cachedFormatter<Formatter>(key: string, build: () => Formatter): Formatter {
  if (!cache.has(key)) cache.set(key, build());
  return cache.get(key) as Formatter;
}
