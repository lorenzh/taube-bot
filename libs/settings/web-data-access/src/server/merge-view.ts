import type { SettingsChanged, ServerSettingsView } from '@taube-bot/settings/contracts';

/**
 * Takes an answer of the server in: the newer revision wins, so a slow `GET` or a replayed
 * event never puts back what a later save replaced. The host memory is not ordered, so the
 * latest answer's counts.
 */
export function mergeView(
  current: ServerSettingsView | null,
  incoming: ServerSettingsView,
): ServerSettingsView {
  if (current === null || incoming.settings.revision >= current.settings.revision) return incoming;
  return { settings: current.settings, host: incoming.host };
}

/**
 * A `settings.changed` event carries only the settings; the host memory stays as it was. An
 * event that arrives before the first load is kept too, so the load, which may have been
 * read before the change, does not put the old values back; its answer brings the host.
 */
export function mergeChanged(
  current: ServerSettingsView | null,
  changed: SettingsChanged,
): ServerSettingsView {
  if (current === null) return { settings: changed, host: null };
  return changed.revision > current.settings.revision
    ? { settings: changed, host: current.host }
    : current;
}
