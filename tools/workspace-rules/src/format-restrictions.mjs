// Dates, times and numbers are formatted only through the format functions of
// libs/shared/util (spec §10.4, E74). These rules forbid the ways around them
// everywhere else. Angular templates have no rule for pipes; forbidding the
// imports of DatePipe, DecimalPipe and CommonModule keeps `| date` and
// `| number` from compiling instead.

const USE_FORMAT_FUNCTIONS = 'Format through @taube-bot/shared/util (spec §10.4, E74).';

const ANGULAR_FORMATTING = [
  'CommonModule',
  'DatePipe',
  'DecimalPipe',
  'PercentPipe',
  'CurrencyPipe',
  'formatDate',
  'formatNumber',
  'formatPercent',
  'formatCurrency',
];

const INTL_FORMATTERS = ['DateTimeFormat', 'NumberFormat', 'RelativeTimeFormat'];

/** Flat config entries for the root config; libs/shared/util turns them off again. */
export const formatRestrictionConfigs = [
  {
    files: ['**/*.ts', '**/*.mts', '**/*.cts', '**/*.js', '**/*.mjs'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@angular/common',
              importNames: ANGULAR_FORMATTING,
              message: USE_FORMAT_FUNCTIONS,
            },
          ],
          patterns: [
            {
              group: ['date-fns', 'date-fns/*', '@date-fns/tz', '@date-fns/tz/*'],
              message: USE_FORMAT_FUNCTIONS,
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'CallExpression[callee.property.name=/^toLocale(Date|Time)?String$/]',
          message: USE_FORMAT_FUNCTIONS,
        },
      ],
      'no-restricted-properties': [
        'error',
        ...INTL_FORMATTERS.map((property) => ({
          object: 'Intl',
          property,
          message: USE_FORMAT_FUNCTIONS,
        })),
      ],
    },
  },
];

/** For libs/shared/util only: the one place that formats with these APIs. */
export const formatFunctionsHomeConfig = {
  files: ['**/*.ts'],
  rules: {
    'no-restricted-imports': 'off',
    'no-restricted-syntax': 'off',
    'no-restricted-properties': 'off',
  },
};
