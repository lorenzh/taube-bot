import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import typescript from 'highlight.js/lib/languages/typescript';
import type { Tokens } from 'marked';
import { escapeHtml } from './html-escape';

const MAX_SOURCE_CHARS = 8 * 1024;
const MAX_MARKUP_CHARS = 32 * 1024;

const highlighter = hljs.newInstance();
for (const [name, grammar] of Object.entries({ bash, javascript, json, python, typescript })) {
  highlighter.registerLanguage(name, grammar);
}

/** Only explicit, registered languages. Never auto-detect or load a grammar from the answer. */
function highlight(text: string, language: string): string {
  if (text.length > MAX_SOURCE_CHARS || !highlighter.getLanguage(language)) return escapeHtml(text);
  try {
    const { value } = highlighter.highlight(text, { language, ignoreIllegals: true });
    if (value.length <= MAX_MARKUP_CHARS) return value;
  } catch {
    // A grammar failure affects only this block.
  }
  return escapeHtml(text);
}

export function code({ text, lang }: Tokens.Code): string {
  const language = lang?.split(/\s/, 1)[0] ?? '';
  const body = highlight(text, language);
  return `<pre><code>${body}${body.endsWith('\n') ? '' : '\n'}</code></pre>\n`;
}
