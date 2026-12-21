import nx from '@nx/eslint-plugin';
import baseConfig from '../../eslint.config.mjs';
import { noFixedTextConfigs } from '../../tools/workspace-rules/src/template-text.mjs';

const eslintConfig = [
  ...nx.configs['flat/angular'],
  ...nx.configs['flat/angular-template'],
  ...baseConfig,
  {
    files: ['**/*.ts'],
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'ta',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'ta',
          style: 'kebab-case',
        },
      ],
    },
  },
  {
    files: ['**/*.html'],
    // Complex conditions belong in computed() (spec §10.4).
    rules: {
      '@angular-eslint/template/cyclomatic-complexity': ['error', { maxComplexity: 5 }],
      '@angular-eslint/template/conditional-complexity': ['error', { maxComplexity: 3 }],
    },
  },
  // Texts only through Transloco keys (spec §10.4).
  ...noFixedTextConfigs,
];

export default eslintConfig;
