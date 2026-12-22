export type SourceLanguage = 'markdown' | 'bash';

interface Run {
  text: string;
  style: string;
}

const MAX_RUNS = 1024;
const code = 'font-mono bg-muted rounded-sm';
const accent = 'text-blue-800 dark:text-blue-300';
const literal = 'text-emerald-800 dark:text-emerald-300';

// Delimiters cannot occur inside the corresponding match. Even an unclosed
// string or emphasis span only scans as far as the next delimiter or EOL.
const markdown = /^\s*(?:[-+*>]|\d+\.)(?=\s)|`[^`]+`|\*\*[^*]+\*\*|__[^_]+__/g;
const shell =
  /(?<!\S)#.*|"[^"]*"|'[^']*'|\$\w+|\b(?:if|then|else|elif|fi|for|in|do|done|while|case|esac|export|set|exit|echo)\b/g;

function shellStyle(token: string): string {
  if (token.startsWith('#')) return 'italic text-muted-foreground';
  if (/^["']/.test(token)) return literal;
  return accent;
}

function markdownStyle(token: string): string {
  if (token.startsWith('`')) return code;
  if (/^(\*\*|__)/.test(token)) return 'font-bold';
  return accent;
}

function* inline(line: string, language: SourceLanguage): Generator<Run> {
  const bash = language === 'bash';
  let cursor = 0;
  for (const match of line.matchAll(bash ? shell : markdown)) {
    if (cursor < match.index) yield { text: line.slice(cursor, match.index), style: '' };
    const text = match[0];
    yield { text, style: bash ? shellStyle(text) : markdownStyle(text) };
    cursor = match.index + text.length;
  }
  if (cursor < line.length) yield { text: line.slice(cursor), style: '' };
}

function fenceMarker(line: string): string {
  return /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1] ?? '';
}

function* lines(source: string, language: SourceLanguage): Generator<Run> {
  let fence = '';
  for (const text of source.split(/(\r\n|\n|\r)/)) {
    if (!text) continue;
    if (language === 'bash') {
      yield* inline(text, language);
      continue;
    }
    const marker = fenceMarker(text);
    if (fence || marker) {
      if (!fence) fence = marker;
      else if (text.trim().startsWith(fence) && marker === text.trim()) fence = '';
      yield { text, style: code };
    } else if (/^ {0,3}#{1,6}\s/.test(text)) {
      yield { text, style: 'font-semibold text-[1.08em] text-foreground' };
    } else {
      yield* inline(text, language);
    }
  }
}

export function sourceRuns(source: string, language: SourceLanguage): Run[] {
  const runs: Run[] = [];
  let cursor = 0;
  for (const run of lines(source, language)) {
    if (runs.length === MAX_RUNS - 1) {
      runs.push({ text: source.slice(cursor), style: '' });
      break;
    }
    runs.push(run);
    cursor += run.text.length;
  }
  return runs;
}
