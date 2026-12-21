import { LAUNCHER_ROUTES } from '@taube-bot/platform/launcher-contracts';

type Route = (typeof LAUNCHER_ROUTES)[keyof typeof LAUNCHER_ROUTES];

/** Fills the `:name` and `:execId` of a route; both are checked slugs, so they need no escaping beyond this. */
export function routePath(route: Route, params: Readonly<Record<string, string>> = {}): string {
  return route.replace(/:(\w+)/g, (_match, key: string) => encodeURIComponent(params[key] ?? ''));
}
