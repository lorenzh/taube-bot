/** Places for open WebSockets, per session and in total (spec §11.5, one user). */
export interface ConnectionLimits {
  /** Takes a place for the session; false when the session or the server is full. */
  take(sessionId: string): boolean;
  give(sessionId: string): void;
}

export function createConnectionLimits(limits: {
  readonly perSession: number;
  readonly total: number;
}): ConnectionLimits {
  const perSession = new Map<string, number>();
  let total = 0;
  return {
    take(sessionId) {
      const used = perSession.get(sessionId) ?? 0;
      if (used >= limits.perSession || total >= limits.total) return false;
      perSession.set(sessionId, used + 1);
      total += 1;
      return true;
    },
    give(sessionId) {
      const used = (perSession.get(sessionId) ?? 1) - 1;
      if (used === 0) perSession.delete(sessionId);
      else perSession.set(sessionId, used);
      total -= 1;
    },
  };
}
