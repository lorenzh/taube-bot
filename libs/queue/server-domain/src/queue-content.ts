import { QUEUE_CONTENT_MAX_BYTES } from '@taube-bot/queue/contracts';

/** Replaces the reports that no longer fit into a bundled `subagent` entry. */
export const FEEDBACK_OVERFLOW_MARKER = '[More sub-agents ended; their reports are in the app.]';

/** Separates the reports of several sub-agents bundled into one entry. */
const SEPARATOR = '\n\n';
const OVERFLOW_TAIL = `${SEPARATOR}${FEEDBACK_OVERFLOW_MARKER}`;

const utf8Bytes = (text: string) => Buffer.byteLength(text, 'utf8');

export const fitsQueue = (content: string) => utf8Bytes(content) <= QUEUE_CONTENT_MAX_BYTES;

/** The longest start of `text` within `maxBytes`, cut between characters. */
function cutToBytes(text: string, maxBytes: number): string {
  let bytes = 0;
  let end = 0;
  for (const character of text) {
    bytes += utf8Bytes(character);
    if (bytes > maxBytes) break;
    end += character.length;
  }
  return text.slice(0, end);
}

/**
 * Adds a report to a bundled `subagent` entry. When it does not fit, the entry keeps its
 * first part and ends with the marker line once; later reports are left out.
 */
export function joinFeedback(existing: string, report: string): string {
  // Once reports were left out, later ones are too, so the order of the reports stays.
  if (existing.endsWith(OVERFLOW_TAIL)) return existing;
  const joined = `${existing}${SEPARATOR}${report}`;
  if (fitsQueue(joined)) return joined;
  const room = QUEUE_CONTENT_MAX_BYTES - utf8Bytes(OVERFLOW_TAIL);
  return `${cutToBytes(existing, room)}${OVERFLOW_TAIL}`;
}
