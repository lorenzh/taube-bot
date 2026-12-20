import { DOMAIN_PUBLIC_TYPES, DOMAINS } from './tag-scheme.mjs';

// Tags cannot say "another domain only through its contracts or server-domain":
// a tag constraint looks at one tag of the target at a time. This rule reads the
// domain and type from the import path instead. It relies on the alias scheme
// `@taube-bot/<scope>/<type>` for `libs/<scope>/<type>`, which the architecture
// test enforces.
const SOURCE_PATTERN = /[\\/]libs[\\/]([^\\/]+)[\\/]/;
const IMPORT_PATTERN = /^@taube-bot\/([^/]+)\/([^/]+)/;

function sourceDomain(filename) {
  const domain = SOURCE_PATTERN.exec(filename)?.[1];
  return domain !== undefined && DOMAINS.includes(domain) ? domain : undefined;
}

function isForbidden(domain, specifier) {
  const match = IMPORT_PATTERN.exec(specifier);
  if (!match) return false;
  const [, scope, type] = match;
  return scope !== domain && DOMAINS.includes(scope) && !DOMAIN_PUBLIC_TYPES.includes(type);
}

/** @type {import('eslint').Rule.RuleModule} */
export const domainPublicApi = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Import another domain only through its contracts or server-domain library',
    },
    schema: [],
    messages: {
      forbidden:
        'Import "{{specifier}}" from another domain only through its contracts or server-domain library (docs/development/architecture.md#dependency-rules).',
    },
  },
  create(context) {
    const domain = sourceDomain(context.filename);
    if (domain === undefined) return {};
    const check = (node) => {
      const specifier = node.source?.value;
      if (typeof specifier === 'string' && isForbidden(domain, specifier)) {
        context.report({ node, messageId: 'forbidden', data: { specifier } });
      }
    };
    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
    };
  },
};
