/**
 * The typed interface between the app and its Markdown worker (spec §10.4). The worker turns
 * Markdown into HTML in pieces; the app sanitizes every piece before it reaches the page
 * (`@taube-bot/shared/markdown`), so the worker's answer is never trusted.
 */

/** Longest text that is rendered as Markdown; a longer one stays plain text. */
export const MARKDOWN_MAX_CHARS = 262_144;

/**
 * Source characters a piece covers at least, except the last. Pieces keep one sanitizing step
 * and one DOM insertion short, so the main thread can answer input between two of them.
 */
export const MARKDOWN_PIECE_CHARS = 8_192;

export interface MarkdownRequest {
  /** Names the request in the answer. */
  readonly id: number;
  readonly text: string;
}

export type MarkdownResponse =
  | { readonly id: number; readonly ok: true; readonly pieces: readonly string[] }
  | { readonly id: number; readonly ok: false };
