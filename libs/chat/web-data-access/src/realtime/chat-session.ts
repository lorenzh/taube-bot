import { InjectionToken } from '@angular/core';

/**
 * What the WebSocket needs to know of the login. The chat domain does not depend on the auth
 * domain, so the app provides it (`apps/web/src/app/chat.routes.ts`).
 */
export interface ChatSession {
  /** Whether the session still exists; asked after repeated failed connects. */
  isSignedIn(): Promise<boolean>;
  /** The server ended the session: the app is signed out from now on. */
  expire(): void;
}

export const CHAT_SESSION = new InjectionToken<ChatSession>('CHAT_SESSION');
