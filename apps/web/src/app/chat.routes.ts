import { inject } from '@angular/core';
import type { Route } from '@angular/router';
import { AuthApi, SessionStore } from '@taube-bot/auth/web-data-access';
import { CHAT_SESSION, ChatRealtime, type ChatSession } from '@taube-bot/chat/web-data-access';
import { VaultRequests } from '@taube-bot/vault/web-feature';
import { chatRoutes, VAULT_REQUESTS } from '@taube-bot/chat/web-feature';

/** The chat's view of the auth session: the domains may not import each other, so the app joins them. */
export function chatSession(): ChatSession {
  const api = inject(AuthApi);
  const session = inject(SessionStore);
  return {
    isSignedIn: async () => {
      const answer = await api.hasSession();
      // A check that fails (no connection) proves nothing: only a clear "no" ends the session.
      return !answer.ok || answer.value;
    },
    expire: () => session.expire(),
  };
}

/**
 * The agent list and the chats. The WebSocket lives here, in the lazy route: it opens when a
 * page listens and closes with the last one, and its code stays out of the initial bundle.
 */
export default [
  {
    path: '',
    providers: [
      { provide: VAULT_REQUESTS, useValue: VaultRequests },
      ChatRealtime,
      { provide: CHAT_SESSION, useFactory: chatSession },
    ],
    children: chatRoutes,
  },
] satisfies Route[];
