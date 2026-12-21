/** Where the app API mounts the server settings routes (`GET` and `PATCH`). */
export const SERVER_SETTINGS_API = '/api/settings/server';

/** The realtime event that tells every open device about a saved change (spec §11.3, E73). */
export const SETTINGS_CHANGED = 'settings.changed';

/** Largest request body of `PATCH`: three small numbers. */
export const SERVER_SETTINGS_BODY_LIMIT_BYTES = 1024;

/**
 * Memory per Taube session in MiB, from which the page suggests `maxSessions` for a container
 * below 3 GiB: 1 session per 0.75 GiB until U14 is measured (spec §8.4).
 */
export const MEMORY_PER_TAUBE_SESSION_MIB = 768;
