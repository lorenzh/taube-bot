// Tag scheme of the workspace (spec §10.4). Every Nx project has exactly one tag
// of each dimension: `scope:`, `type:` and `platform:`. ESLint builds its import
// rules from this file and the architecture test checks every project against it,
// so a change here is a change to the rules. Explained in docs/development/conventions.md.

/**
 * Domains of spec §10.4, plus `runtime` (container state machine and control, spec §2)
 * `queue` (turn queue, spec §2.3) and `agent-api` (the API of the agent containers, spec §4, §8.2).
 * A domain gets only the libraries it needs.
 */
export const DOMAINS = [
  'auth',
  'agents',
  'chat',
  'subagents',
  'routines',
  'vault',
  'audit',
  'search',
  'push',
  'settings',
  'backup',
  'logins',
  'launcher',
  'runtime',
  'queue',
  'agent-api',
];

/**
 * Allowed dependencies between domains. It mirrors the table "Dependency rules"
 * in docs/development/architecture.md; the architecture test fails when they differ.
 * A domain that is missing here depends on no other domain.
 */
export const DOMAIN_DEPENDENCIES = {
  chat: ['agents', 'queue', 'runtime'],
  subagents: ['agents', 'chat'],
  routines: ['agents', 'chat'],
  vault: ['audit'],
  runtime: ['agents', 'queue'],
  settings: ['runtime', 'push'],
  search: ['chat', 'subagents'],
  'agent-api': ['agents', 'audit', 'chat', 'queue', 'routines', 'runtime', 'vault'],
};

/** Scopes of libraries that belong to no domain; every domain may use them. */
export const COMMON_SCOPES = ['shared', 'platform'];

/** Scopes of apps, E2E suites and workspace tools (apps/launcher uses the `launcher` domain). */
export const APP_SCOPES = ['web', 'server', 'ta', 'tools'];

const ALL_PLATFORMS = ['web', 'server', 'shared'];

/**
 * Library types: the platforms a library of the type may have and the types it
 * may import. Inside a domain imports go only downwards; every type may use
 * `contracts` and `util`. Cross-domain imports go only to `contracts` or
 * `server-domain` (rule `taube-bot/domain-public-api`).
 */
export const LIBRARY_TYPES = {
  contracts: { platforms: ['shared'], imports: ['contracts', 'util'] },
  util: { platforms: ALL_PLATFORMS, imports: ['util', 'contracts'] },
  'server-api': {
    platforms: ['server'],
    imports: ['server-domain', 'contracts', 'util', 'platform'],
  },
  'server-domain': {
    platforms: ['server'],
    imports: ['server-domain', 'server-data', 'contracts', 'util', 'platform'],
  },
  'server-data': { platforms: ['server'], imports: ['contracts', 'util', 'platform'] },
  'web-data-access': { platforms: ['web'], imports: ['contracts', 'util', 'platform'] },
  'web-feature': {
    platforms: ['web'],
    imports: ['web-ui', 'web-data-access', 'contracts', 'util', 'platform'],
  },
  'web-ui': { platforms: ['web'], imports: ['web-ui', 'contracts', 'util'] },
  platform: { platforms: ALL_PLATFORMS, imports: ['platform', 'contracts', 'util'] },
};

/** Types of projects that are not libraries. They may import every library they wire. */
export const APP_TYPES = ['app', 'e2e', 'tool'];

/** Platforms: web code runs in the browser, server code on Bun, shared code on both. */
export const PLATFORM_IMPORTS = {
  web: ['web', 'shared'],
  server: ['server', 'shared'],
  shared: ['shared'],
};

/** Library types another domain may import. */
export const DOMAIN_PUBLIC_TYPES = ['contracts', 'server-domain'];

const tags = (dimension, values) => values.map((value) => `${dimension}:${value}`);

/**
 * Scopes that only their own app and libraries may import, also not from apps,
 * which may import every other library. `launcher` holds the Docker client;
 * the server has none and reaches Docker only through the launcher API (spec §1.1).
 */
export const PRIVATE_SCOPES = ['launcher'];

function scopeConstraints() {
  const domainConstraints = DOMAINS.map((domain) => ({
    sourceTag: `scope:${domain}`,
    onlyDependOnLibsWithTags: tags('scope', [
      domain,
      ...(DOMAIN_DEPENDENCIES[domain] ?? []),
      ...COMMON_SCOPES,
    ]),
  }));
  // Domains and platform never list a private scope, so only the other app scopes need a rule.
  const privateConstraints = APP_SCOPES.map((scope) => ({
    sourceTag: `scope:${scope}`,
    notDependOnLibsWithTags: tags('scope', PRIVATE_SCOPES),
  }));
  return [
    ...domainConstraints,
    ...privateConstraints,
    { sourceTag: 'scope:platform', onlyDependOnLibsWithTags: tags('scope', COMMON_SCOPES) },
    { sourceTag: 'scope:shared', onlyDependOnLibsWithTags: ['scope:shared'] },
  ];
}

function typeConstraints() {
  const libraryConstraints = Object.entries(LIBRARY_TYPES).map(([type, { imports }]) => ({
    sourceTag: `type:${type}`,
    onlyDependOnLibsWithTags: tags('type', imports),
  }));
  const appConstraints = APP_TYPES.map((type) => ({
    sourceTag: `type:${type}`,
    onlyDependOnLibsWithTags: ['*'],
  }));
  return [...libraryConstraints, ...appConstraints];
}

function platformConstraints() {
  return Object.entries(PLATFORM_IMPORTS).map(([platform, imports]) => ({
    sourceTag: `platform:${platform}`,
    onlyDependOnLibsWithTags: tags('platform', imports),
  }));
}

/**
 * `depConstraints` for `@nx/enforce-module-boundaries`. Nx applies every
 * constraint whose source tag a project has, so an import must pass the scope,
 * the type and the platform rule.
 */
export function buildDepConstraints() {
  return [...scopeConstraints(), ...typeConstraints(), ...platformConstraints()];
}
