import { domainPublicApi } from './domain-public-api.mjs';
import { buildDepConstraints } from './tag-scheme.mjs';

/** Flat config entries for the import rules of spec §10.4, shared by the root config and its test. */
export const moduleBoundaryConfigs = [
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    plugins: { 'taube-bot': { rules: { 'domain-public-api': domainPublicApi } } },
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: true,
          allow: ['^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$'],
          depConstraints: buildDepConstraints(),
        },
      ],
      'taube-bot/domain-public-api': 'error',
    },
  },
];
