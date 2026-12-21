/**
 * Failures that only the browser can have, next to the codes the server sends (`CHAT_ERROR`
 * and others). Same shape, so the app translates both with `errors.<code>`.
 */
export const CHAT_CLIENT_ERROR = {
  /** The server did not answer. */
  network: 'chat-client.network',
  /** An answer the app cannot read, or an error without a known code. */
  failed: 'chat-client.failed',
} as const;

export type ChatClientErrorCode = (typeof CHAT_CLIENT_ERROR)[keyof typeof CHAT_CLIENT_ERROR];
