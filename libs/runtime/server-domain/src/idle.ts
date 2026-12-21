const MS_PER_MINUTE = 60_000;

/** The agent's own idle time if it has one, else the global setting (spec §2.1). */
export function resolveIdleMinutes(agentOverride: number | null, globalMinutes: number): number {
  return agentOverride ?? globalMinutes;
}

export function minutesToMs(minutes: number): number {
  return minutes * MS_PER_MINUTE;
}

/** Idle time is now minus the last activity (spec §2.1); the limit itself counts as reached. */
export function isIdleFor(lastActivityAt: Date, now: Date, idleMinutes: number): boolean {
  return now.getTime() - lastActivityAt.getTime() >= minutesToMs(idleMinutes);
}
