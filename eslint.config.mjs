import nx from '@nx/eslint-plugin';
import sonarjs from 'eslint-plugin-sonarjs';
import { formatRestrictionConfigs } from './tools/workspace-rules/src/format-restrictions.mjs';
import { moduleBoundaryConfigs } from './tools/workspace-rules/src/module-boundaries.mjs';

// Shared rules for app and server (spec §10.4, E60). The numbers are starting values.
const SIZE_AND_COMPLEXITY = {
  'sonarjs/cognitive-complexity': ['error', 15],
  complexity: ['error', 10],
  'max-depth': ['error', 3],
  'max-params': ['error', 4],
  'max-lines-per-function': ['error', { max: 40, skipBlankLines: true, skipComments: true }],
  'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
};

const eslintConfig = [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    ignores: ['**/dist', '**/out-tsc', '**/test-output', '**/playwright-report', '**/test-results'],
  },
  // Import rules from the tag scheme (spec §10.4); see tools/workspace-rules.
  ...moduleBoundaryConfigs,
  // Formatting only through libs/shared/util (spec §10.4, E74).
  ...formatRestrictionConfigs,
  {
    files: ['**/*.ts', '**/*.mts', '**/*.cts'],
    plugins: { sonarjs },
    rules: SIZE_AND_COMPLEXITY,
  },
  {
    // Test suites group many cases in one describe callback.
    files: ['**/*.spec.ts', '**/*.test.ts'],
    rules: { 'max-lines-per-function': 'off' },
  },
];

export default eslintConfig;
