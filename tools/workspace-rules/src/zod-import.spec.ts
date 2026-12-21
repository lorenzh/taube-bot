import { beforeAll, describe, expect, it } from 'bun:test';
import { ESLint } from 'eslint';
import { join } from 'node:path';
import { WORKSPACE_ROOT } from './workspace';

// The named `z` export of zod defeats tree-shaking in the app build (initial bundle 508 kB
// with the namespace import, 852 kB with `import { z }`), so every project imports the namespace.

const RULE = 'no-restricted-syntax';
const ESLINT_TIMEOUT_MS = 60_000;
const FILES = [
  'libs/shared/contracts/src/zod-probe.ts',
  'libs/shared/util/src/zod-probe.ts',
  'apps/server/src/zod-probe.ts',
  'apps/web/src/app/zod-probe.ts',
];

let eslint: ESLint;

async function findings(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(WORKSPACE_ROOT, file) });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'parse-error');
}

describe('zod is imported as a namespace', () => {
  beforeAll(() => {
    eslint = new ESLint({ cwd: WORKSPACE_ROOT, ruleFilter: ({ ruleId }) => ruleId === RULE });
  });

  it.each(FILES)(
    'flags the named z import in %s',
    async (file) => {
      expect(
        await findings(file, "import { z } from 'zod';\nexport const s = z.string();"),
      ).toEqual([RULE]);
    },
    ESLINT_TIMEOUT_MS,
  );

  it(
    'flags a named type import of z',
    async () => {
      const code = "import type { z } from 'zod';\nexport type S = z.ZodString;";
      expect(await findings(FILES[0] ?? '', code)).toEqual([RULE]);
    },
    ESLINT_TIMEOUT_MS,
  );

  it(
    'flags a re-export of z',
    async () => {
      expect(await findings(FILES[0] ?? '', "export { z } from 'zod';")).toEqual([RULE]);
    },
    ESLINT_TIMEOUT_MS,
  );

  it(
    'accepts the namespace import',
    async () => {
      const code = [
        "import * as z from 'zod';",
        "import type * as zt from 'zod';",
        'export const s = z.string();',
        'export type S = zt.ZodString;',
      ].join('\n');
      expect(await findings(FILES[0] ?? '', code)).toEqual([]);
    },
    ESLINT_TIMEOUT_MS,
  );
});
