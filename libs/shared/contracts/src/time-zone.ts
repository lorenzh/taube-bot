// Results per zone name; the set of zones a runtime knows does not change while it runs.
const knownZones = new Map<string, boolean>();

function constructsFormatter(zone: string): boolean {
  try {
    // eslint-disable-next-line no-restricted-properties -- validates a zone name, formats nothing; contracts cannot import shared/util
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Whether the runtime knows the zone, including aliases such as `Etc/UTC` or
 * `Asia/Calcutta` that Linux hosts report and `Intl.supportedValuesOf` omits.
 */
export function isTimeZone(zone: string): boolean {
  let known = knownZones.get(zone);
  if (known === undefined) {
    known = constructsFormatter(zone);
    knownZones.set(zone, known);
  }
  return known;
}
