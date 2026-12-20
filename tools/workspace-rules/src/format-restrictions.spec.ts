import { beforeAll, describe, expect, it } from 'bun:test';
import { ESLint } from 'eslint';
import { join } from 'node:path';
import { WORKSPACE_ROOT } from './workspace';

// Lints synthetic code at paths of real projects with the real configs, so the
// test also proves that each project config picks up the root rules.

const SERVER_FILE = 'apps/server/src/format-probe.ts';
const WEB_FILE = 'apps/web/src/app/format-probe.ts';
const UTIL_FILE = 'libs/shared/util/src/format/format-probe.ts';
const FORMAT_RULES = ['no-restricted-imports', 'no-restricted-syntax', 'no-restricted-properties'];
const ESLINT_TIMEOUT_MS = 60_000;

let eslint: ESLint;

async function formatRulesFor(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(WORKSPACE_ROOT, file) });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'parse-error');
}

describe('§10.4, E74: formatting only through libs/shared/util', () => {
  beforeAll(() => {
    // Only the format rules run; the import rules need an Nx project graph.
    eslint = new ESLint({
      cwd: WORKSPACE_ROOT,
      ruleFilter: ({ ruleId }) => FORMAT_RULES.includes(ruleId),
    });
  });

  it.each([
    ['toLocaleDateString', 'export const day = new Date().toLocaleDateString();'],
    ['toLocaleTimeString', 'export const time = new Date().toLocaleTimeString();'],
    ['toLocaleString on a date', 'export const both = new Date().toLocaleString();'],
    ['toLocaleString on a number', 'export const size = (1234.5).toLocaleString();'],
  ])(
    'fails on %s',
    async (_name, code) => {
      expect(await formatRulesFor(SERVER_FILE, code)).toEqual(['no-restricted-syntax']);
    },
    ESLINT_TIMEOUT_MS,
  );

  it.each([
    ['Intl.DateTimeFormat', "export const f = new Intl.DateTimeFormat('de');"],
    ['Intl.NumberFormat', "export const f = new Intl.NumberFormat('de');"],
    ['Intl.RelativeTimeFormat', "export const f = new Intl.RelativeTimeFormat('de');"],
    [
      'the device zone through Intl',
      'export const zone = Intl.DateTimeFormat().resolvedOptions();',
    ],
  ])(
    'fails on %s',
    async (_name, code) => {
      expect(await formatRulesFor(WEB_FILE, code)).toEqual(['no-restricted-properties']);
    },
    ESLINT_TIMEOUT_MS,
  );

  it.each([
    ['date-fns', "export { format } from 'date-fns';"],
    ['a date-fns locale', "export { de } from 'date-fns/locale';"],
    ['@date-fns/tz', "export { TZDate } from '@date-fns/tz';"],
    ['DatePipe', "export { DatePipe } from '@angular/common';"],
    ['DecimalPipe', "export { DecimalPipe } from '@angular/common';"],
    [
      'CommonModule, which brings the date and number pipes',
      "export { CommonModule } from '@angular/common';",
    ],
    ["Angular's formatDate", "export { formatDate } from '@angular/common';"],
  ])(
    'fails on an import of %s',
    async (_name, code) => {
      expect(await formatRulesFor(WEB_FILE, code)).toEqual(['no-restricted-imports']);
    },
    ESLINT_TIMEOUT_MS,
  );

  it(
    'allows other imports from @angular/common',
    async () => {
      const code =
        "export { provideHttpClient } from '@angular/common/http';\nexport { NgOptimizedImage } from '@angular/common';";
      expect(await formatRulesFor(WEB_FILE, code)).toEqual([]);
    },
    ESLINT_TIMEOUT_MS,
  );

  it(
    'allows date-fns and Intl inside libs/shared/util',
    async () => {
      const code = [
        "export { format } from 'date-fns';",
        "export const f = new Intl.NumberFormat('de');",
        'export const day = new Date().toLocaleDateString();',
      ].join('\n');
      expect(await formatRulesFor(UTIL_FILE, code)).toEqual([]);
    },
    ESLINT_TIMEOUT_MS,
  );
});
