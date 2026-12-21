export interface UserAgentDescription {
  readonly browser: string | null;
  readonly system: string | null;
}

type Rule = readonly [name: string, pattern: RegExp];

// The first match wins: Edge and Opera also say "Chrome", Chrome also says "Safari", and
// iPhones also say "Mac OS X".
const BROWSERS: readonly Rule[] = [
  ['Edge', /Edg(?:e|A|iOS)?\//],
  ['Opera', /OPR\//],
  ['Firefox', /Firefox\/|FxiOS\//],
  ['Chrome', /Chrome\/|CriOS\//],
  ['Safari', /Safari\//],
];

const SYSTEMS: readonly Rule[] = [
  ['Android', /Android/],
  ['iOS', /iPhone|iPad|iPod/],
  ['Windows', /Windows/],
  ['macOS', /Mac OS X|Macintosh/],
  ['Linux', /Linux|X11/],
];

const firstMatch = (rules: readonly Rule[], text: string): string | null =>
  rules.find(([, pattern]) => pattern.test(text))?.[0] ?? null;

/** Browser and system named in a session's user agent, for the device list (spec §11.4). */
export function describeUserAgent(userAgent: string | null): UserAgentDescription {
  if (userAgent === null) return { browser: null, system: null };
  return { browser: firstMatch(BROWSERS, userAgent), system: firstMatch(SYSTEMS, userAgent) };
}
