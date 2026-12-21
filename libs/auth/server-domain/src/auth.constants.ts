const MS_PER_MINUTE = 60_000;
const SECONDS_PER_DAY = 86_400;
const MS_PER_SECOND = 1000;

/** Spec §11.4: a setup token is valid for 30 min. */
export const SETUP_TOKEN_TTL_MS = 30 * MS_PER_MINUTE;

/** Spec §11.4: sessions slide and end after at most 30 days without use. */
export const SESSION_EXPIRES_IN_S = 30 * SECONDS_PER_DAY;
/** A used session gets its 30 days back at most once a day. */
export const SESSION_UPDATE_AGE_S = SECONDS_PER_DAY;

/** The security log keeps 90 days, and never more than this many rows. */
export const SECURITY_LOG_RETENTION_MS = 90 * SECONDS_PER_DAY * MS_PER_SECOND;
export const SECURITY_LOG_MAX_ENTRIES = 10_000;

/**
 * Open passkey challenges (5 min each). The rate limit bounds them per client; this cap
 * bounds them for many clients at once.
 */
export const MAX_OPEN_CHALLENGES = 10_000;

/** Where Better Auth and the own auth routes live. */
export const AUTH_BASE_PATH = '/api/auth';

/**
 * Header that carries the client address the server determined (spec §11.5) to Better
 * Auth. The routes always overwrite it, so a client cannot choose its own.
 */
export const CLIENT_ADDRESS_HEADER = 'x-taube-bot-client-address';

/** Taube Bot has one user (spec §1); Better Auth needs an email, which is never used. */
export const OWNER = { email: 'owner@taube-bot.invalid', name: 'Owner' } as const;

export const APP_NAME = 'Taube Bot';
