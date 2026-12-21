import { beforeAll, describe, expect, it } from 'bun:test';
import { type FixtureImport, type FixtureLibrary, lintFixture } from './fixture-workspace';

const BOUNDARIES = '@nx/enforce-module-boundaries';
const PUBLIC_API = 'taube-bot/domain-public-api';
const NX_TIMEOUT_MS = 120_000;

const library = (path: string, platform: string): FixtureLibrary => {
  const [scope, type] = path.split('/');
  return { path, tags: [`scope:${scope}`, `type:${type}`, `platform:${platform}`] };
};

const LIBRARIES: readonly FixtureLibrary[] = [
  library('agents/contracts', 'shared'),
  library('agents/server-domain', 'server'),
  library('agents/server-data', 'server'),
  library('agents/web-feature', 'web'),
  library('chat/contracts', 'shared'),
  library('chat/util', 'shared'),
  library('chat/server-api', 'server'),
  library('chat/server-domain', 'server'),
  library('chat/server-data', 'server'),
  library('chat/web-feature', 'web'),
  library('chat/web-ui', 'web'),
  library('chat/web-data-access', 'web'),
  library('audit/contracts', 'shared'),
  { path: 'shared/util', tags: ['scope:shared', 'type:util', 'platform:shared'] },
  { path: 'platform/db', tags: ['scope:platform', 'type:platform', 'platform:server'] },
  library('launcher/server-data', 'server'),
  // Stand-ins for apps/server and apps/launcher: only the tags count for the rules.
  { path: 'server/app', tags: ['scope:server', 'type:app', 'platform:server'] },
  { path: 'launcher/app', tags: ['scope:launcher', 'type:app', 'platform:server'] },
];

/** One file per case: `libs/<source>/src/<case>.ts` imports `@taube-bot/<target>`. */
const imports = (cases: Record<string, readonly [string, string]>): FixtureImport[] =>
  Object.entries(cases).map(([name, [source, target]]) => ({
    file: `libs/${source}/src/${name}.ts`,
    from: `@taube-bot/${target}`,
  }));

const FORBIDDEN = {
  'feature-to-other-feature': ['chat/web-feature', 'agents/web-feature'],
  'ui-to-data-access': ['chat/web-ui', 'chat/web-data-access'],
  'api-to-data': ['chat/server-api', 'chat/server-data'],
  'domain-not-in-table': ['chat/server-domain', 'audit/contracts'],
  'reverse-domain-dependency': ['agents/server-domain', 'chat/contracts'],
  'server-into-web': ['chat/web-data-access', 'platform/db'],
  'other-domain-data': ['chat/server-domain', 'agents/server-data'],
  'cycle-out': ['chat/util', 'chat/contracts'],
  'cycle-back': ['chat/contracts', 'chat/util'],
  'server-to-docker-client': ['server/app', 'launcher/server-data'],
} as const;

const ALLOWED = {
  'api-to-domain': ['chat/server-api', 'chat/server-domain'],
  'domain-to-data': ['chat/server-domain', 'chat/server-data'],
  'domain-to-other-domain': ['chat/server-domain', 'agents/server-domain'],
  'contracts-of-other-domain': ['chat/web-feature', 'agents/contracts'],
  'feature-to-ui': ['chat/web-feature', 'chat/web-ui'],
  'feature-to-data-access': ['chat/web-feature', 'chat/web-data-access'],
  'feature-to-shared': ['chat/web-feature', 'shared/util'],
  'data-to-platform': ['chat/server-data', 'platform/db'],
  'launcher-app-to-docker-client': ['launcher/app', 'launcher/server-data'],
} as const;

/** Every way to name a module in TypeScript; each form is its own file so one report cannot hide another. */
const IMPORT_FORMS: Record<string, (specifier: string) => string> = {
  require: (specifier) => `export const value = require('${specifier}');\n`,
  'import-equals': (specifier) => `import value = require('${specifier}');\nexport { value };\n`,
  'type-import': (specifier) => `export type Value = typeof import('${specifier}');\n`,
  'dynamic-import': (specifier) => `export const value = import('${specifier}');\n`,
};

/** `libs/<source>/src/<form>-<case>.ts` per form: `<case>` is `forbidden` or `allowed`. */
const formImports = (source: string, target: string, kind: string): FixtureImport[] =>
  Object.entries(IMPORT_FORMS).map(([form, code]) => ({
    file: `libs/${source}/src/${form}-${kind}.ts`,
    from: `@taube-bot/${target}`,
    code,
  }));

const FORM_SOURCE = 'chat/server-domain';
const FORM_FILES = Object.keys(IMPORT_FORMS);

describe('§10.4: domain-public-api sees every form of import', () => {
  let reported: Map<string, string[]>;
  const rulesFor = (form: string, kind: string) =>
    reported.get(`libs/${FORM_SOURCE}/src/${form}-${kind}.ts`) ?? ['not linted'];

  beforeAll(() => {
    reported = lintFixture(LIBRARIES, [
      ...formImports(FORM_SOURCE, 'agents/server-data', 'forbidden'),
      ...formImports(FORM_SOURCE, 'agents/contracts', 'allowed'),
    ]);
  }, NX_TIMEOUT_MS);

  it('fails on require, import = require, typeof import and import() of another domain server-data', () => {
    for (const form of FORM_FILES) {
      expect({ form, rules: rulesFor(form, 'forbidden') }).toEqual({
        form,
        rules: expect.arrayContaining([PUBLIC_API]),
      });
    }
  });

  it('allows the same forms for the contracts of another domain', () => {
    for (const form of FORM_FILES) {
      const rules = rulesFor(form, 'allowed');
      expect({
        form,
        reported: rules.includes(PUBLIC_API) || rules.includes('not linted'),
      }).toEqual({ form, reported: false });
    }
  });
});

describe('§10.4: domain-public-api finds the source domain below the workspace root', () => {
  it(
    'uses libs/<domain> of the workspace, not one in a parent folder of the checkout',
    () => {
      // A checkout under /…/libs/chat/… must not turn libs/agents/… files into chat files.
      const source = 'agents/server-domain';
      const reported = lintFixture(
        LIBRARIES,
        [{ file: `libs/${source}/src/forbidden.ts`, from: '@taube-bot/chat/server-data' }],
        { rootFolder: 'libs/chat/checkout' },
      );

      expect(reported.get(`libs/${source}/src/forbidden.ts`)).toContain(PUBLIC_API);
    },
    NX_TIMEOUT_MS,
  );
});

describe('§10.4: import rules of the tag scheme', () => {
  let reported: Map<string, string[]>;
  const rulesFor = (name: string, source: string) =>
    reported.get(`libs/${source}/src/${name}.ts`) ?? ['not linted'];

  beforeAll(() => {
    reported = lintFixture(LIBRARIES, imports({ ...FORBIDDEN, ...ALLOWED }));
  }, NX_TIMEOUT_MS);

  it('fails on an import from libs/chat/web-feature into libs/agents/web-feature', () => {
    const [source] = FORBIDDEN['feature-to-other-feature'];
    expect(rulesFor('feature-to-other-feature', source)).toContain(BOUNDARIES);
  });

  it('fails on an import from web-data-access into web-ui', () => {
    expect(rulesFor('ui-to-data-access', 'chat/web-ui')).toEqual([BOUNDARIES]);
  });

  it('fails on an import from server-data into server-api', () => {
    expect(rulesFor('api-to-data', 'chat/server-api')).toEqual([BOUNDARIES]);
  });

  it('fails on a domain dependency that is not in the table', () => {
    expect(rulesFor('domain-not-in-table', 'chat/server-domain')).toEqual([BOUNDARIES]);
    expect(rulesFor('reverse-domain-dependency', 'agents/server-domain')).toEqual([BOUNDARIES]);
  });

  it('fails on an import of a server library into a web library', () => {
    expect(rulesFor('server-into-web', 'chat/web-data-access')).toEqual([BOUNDARIES]);
  });

  it('fails on a cycle', () => {
    expect(rulesFor('cycle-out', 'chat/util')).toEqual([BOUNDARIES]);
    expect(rulesFor('cycle-back', 'chat/contracts')).toEqual([BOUNDARIES]);
  });

  it('fails on another domain reached past its contracts and server-domain', () => {
    expect(rulesFor('other-domain-data', 'chat/server-domain')).toEqual([PUBLIC_API]);
  });

  it('§1.1: the server cannot import the Docker client of the launcher', () => {
    expect(rulesFor('server-to-docker-client', 'server/app')).toEqual([BOUNDARIES]);
  });

  it('allows imports along the rules', () => {
    for (const [name, [source]] of Object.entries(ALLOWED)) {
      expect({ name, rules: rulesFor(name, source) }).toEqual({ name, rules: [] });
    }
  });
});
