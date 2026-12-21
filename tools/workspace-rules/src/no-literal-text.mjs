// Fixed texts that angular-eslint's `i18n` rule does not see (spec §10.4): string literals in
// bindings and interpolations, e.g. `[label]="'Design'"` or `{{ ok() ? 'Ja' : 'Nein' }}`, and
// the static `value` of inputs and buttons, which that rule treats as code. A literal is fine
// when it is a Transloco key (piped to `transloco`, passed to `t()`, or a branch of a condition
// that is), a parameter of such a call, or code: in an event handler, in a comparison, an `in`
// or `.includes()` check, or bound to an attribute that names code. Template literals
// (`` `a ${b}` ``) are not checked.

const LETTER = /\p{L}/u;
const TRANSLATE_PIPE = 'transloco';
const TRANSLATE_CALLS = new Set(['t', 'translate']);
const CODE_OPERATORS = new Set(['==', '===', '!=', '!==', 'in']);
const CHECK_METHODS = new Set(['includes']);
const VALUE_ELEMENTS = new Set(['input', 'button']);
const WRAPPERS = new Set(['Conditional', 'ParenthesizedExpression']);

/** Bindings whose values are code, by name or by key (`class.active`, `attr.role`). */
const CODE_BINDINGS = new Set([
  'routerLink',
  'class',
  'ngClass',
  'type',
  'name',
  'role',
  'attr.role',
  ...[
    'pressed',
    'checked',
    'expanded',
    'selected',
    'hidden',
    'disabled',
    'current',
    'busy',
    'invalid',
    'modal',
  ].map((state) => `attr.aria-${state}`),
]);
const CODE_BINDING_PREFIXES = ['class.', 'style.'];

const isTranslateCall = (node) => node?.type === 'Call' && TRANSLATE_CALLS.has(node.receiver?.name);

/** A literal that is a key: the input of the pipe or the first argument of `t()`, maybe through a condition. */
function isKey(literal) {
  let child = literal;
  let parent = literal.parent;
  while (
    WRAPPERS.has(parent?.type) &&
    (parent.type !== 'Conditional' || parent.condition !== child)
  ) {
    child = parent;
    parent = parent.parent;
  }
  return (
    (parent?.type === 'BindingPipe' && parent.name === TRANSLATE_PIPE && parent.exp === child) ||
    (isTranslateCall(parent) && parent.args?.[0] === child)
  );
}

/** A value of the parameter object of the pipe or of `t()`. */
function isParameter(literal) {
  const map = literal.parent;
  if (map?.type !== 'LiteralMap') return false;
  const owner = map.parent;
  return (
    (owner?.type === 'BindingPipe' && owner.name === TRANSLATE_PIPE && owner.args?.includes(map)) ||
    (isTranslateCall(owner) && owner.args?.[1] === map)
  );
}

function isCode(literal) {
  const parent = literal.parent;
  if (parent?.type === 'Binary') return CODE_OPERATORS.has(parent.operation);
  return parent?.type === 'Call' && CHECK_METHODS.has(parent.receiver?.name);
}

/** The binding or interpolation that holds an expression node, or undefined for other places. */
function holder(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (current.type === 'BoundEvent') return undefined;
    if (current.type === 'BoundAttribute' || current.type === 'BoundText') return current;
  }
  return undefined;
}

function isCodeBinding(binding, ignored) {
  const key = binding.keySpan?.toString() ?? binding.name;
  return (
    ignored.has(binding.name) ||
    CODE_BINDINGS.has(binding.name) ||
    CODE_BINDINGS.has(key) ||
    CODE_BINDING_PREFIXES.some((prefix) => key.startsWith(prefix))
  );
}

/** A literal with letters that a person would read. */
function isText(node, ignored) {
  if (typeof node.value !== 'string' || !LETTER.test(node.value)) return false;
  if (isKey(node) || isParameter(node) || isCode(node)) return false;
  const binding = holder(node);
  if (binding === undefined) return false;
  return binding.type !== 'BoundAttribute' || !isCodeBinding(binding, ignored);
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
          if (isText(node, ignored)) report(expressionLoc(node), node.value);
        },
        TextAttribute(node) {
          if (node.name !== 'value' || !VALUE_ELEMENTS.has(node.parent?.name)) return;
          if (LETTER.test(node.value)) report(node.loc, node.value);
        },
      };
    },
  };
}
