// Fixed texts that angular-eslint's `i18n` rule does not see (spec §10.4): string literals in
// bindings and interpolations, e.g. `[label]="'Design'"` or `{{ ok() ? 'Ja' : 'Nein' }}`, and
// the static `value` of inputs and buttons, which that rule treats as code. A literal is fine
// when it is piped to `transloco` or passed to a translate call (`t('key')`), and when it is
// code: in an event handler, compared with `===`, or bound to an attribute that names code.

const LETTER = /\p{L}/u;
const TRANSLATE_PIPE = 'transloco';
const TRANSLATE_CALLS = new Set(['t', 'translate']);
const COMPARISONS = new Set(['==', '===', '!=', '!==']);
const VALUE_ELEMENTS = new Set(['input', 'button']);

const isTranslated = (literal, parent) =>
  (parent?.type === 'BindingPipe' && parent.name === TRANSLATE_PIPE && parent.exp === literal) ||
  (parent?.type === 'Call' &&
    TRANSLATE_CALLS.has(parent.receiver?.name) &&
    parent.args?.[0] === literal);

const isComparedValue = (parent) => parent?.type === 'Binary' && COMPARISONS.has(parent.operation);

/** The binding or interpolation that holds an expression node, or undefined for other places. */
function holder(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (current.type === 'BoundEvent') return undefined;
    if (current.type === 'BoundAttribute' || current.type === 'BoundText') return current;
  }
  return undefined;
}

/**
 * @param {readonly string[]} codeAttributes attributes whose bound values name code
 * @returns {import('eslint').Rule.RuleModule}
 */
export function noLiteralText(codeAttributes) {
  const ignored = new Set(codeAttributes);
  return {
    meta: {
      type: 'problem',
      docs: { description: 'Texts in templates come from Transloco keys, not string literals' },
      schema: [],
      messages: {
        literal:
          'Translate "{{text}}" with a Transloco key (docs/development/conventions.md#texts-and-languages).',
      },
    },
    create(context) {
      const report = (loc, text) => context.report({ loc, messageId: 'literal', data: { text } });
      // Expression nodes carry offsets into the template; template nodes carry their `loc`.
      const expressionLoc = ({ sourceSpan: { start, end } }) => ({
        start: context.sourceCode.getLocFromIndex(start),
        end: context.sourceCode.getLocFromIndex(end),
      });
      return {
        LiteralPrimitive(node) {
          if (typeof node.value !== 'string' || !LETTER.test(node.value)) return;
          if (isTranslated(node, node.parent) || isComparedValue(node.parent)) return;
          const binding = holder(node);
          if (binding === undefined) return;
          if (binding.type === 'BoundAttribute' && ignored.has(binding.name)) return;
          report(expressionLoc(node), node.value);
        },
        TextAttribute(node) {
          if (node.name !== 'value' || !VALUE_ELEMENTS.has(node.parent?.name)) return;
          if (LETTER.test(node.value)) report(node.loc, node.value);
        },
      };
    },
  };
}
