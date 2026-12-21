import { stripVTControlCharacters } from 'node:util';
import { loginUrl, type Backend } from '@taube-bot/logins/contracts';

const MAX_LINES = 12;
const DEVICE =
  /^\s*(?:(?:your )?(?:device |one[- ]time |verification |user )?code[:\s]+)?([A-Z0-9]{4,5}-[A-Z0-9]{4,5})\s*$/i;
const LINK = /https:\/\/[^\s<>"'\\]+/g;
const SECRET = /(?:sk-ant-|bearer|token|password|credential|secret|authorization:)/i;
const SAFE_WORDS = new Set(
  'a and any auth authentication browser check click code complete continue could device enter error expired failed for go in link login not now on open or paste please press retry sign the this to try unable use verification visit wait waiting with your'.split(
    ' ',
  ),
);
function displayLine(line: string) {
  const words = line.toLowerCase().match(/[a-z]+/g) ?? [];
  if (SECRET.test(line) || /[^a-zA-Z .,!?():-]/.test(line)) return '•••';
  return words.every((word) => SAFE_WORDS.has(word)) ? line : '•••';
}
const TOKEN = /(?:^|\s)(sk-ant-oat\d{2}-[a-zA-Z0-9_-]{32,512})(?=\s|$)/;
const clean = (input: string) => stripVTControlCharacters(input).replaceAll('\r', '');
// The TUI may move the cursor instead of printing spaces between words.
export const loginRejected = (output: string) => /OAuth\s*Error:/i.test(clean(output));
export const tokenFrom = (output: string) => clean(output).match(TOKEN)?.[1];

/** Only completed lines enter the fallback. Opaque values and terminal controls stay private. */
function fallback(lines: string[]) {
  return lines.slice(-MAX_LINES).map(displayLine).join('\n');
}

export function loginPrompt(backend: Backend, output: string) {
  const lines = clean(output).split('\n');
  lines.pop();
  const complete = lines.join('\n');
  const url =
    complete.match(LINK)?.find((value) => !SECRET.test(value) && loginUrl(backend, value)) ?? null;
  const code =
    backend === 'claude'
      ? null
      : (lines.map((line) => line.match(DEVICE)?.[1]).find(Boolean) ?? null);
  return { url, code, output: url || code ? '' : fallback(lines) };
}
