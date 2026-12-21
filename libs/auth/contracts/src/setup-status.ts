import * as z from 'zod';

/**
 * `GET /api/auth/setup`: whether no passkey exists yet. Then the app shows the setup
 * page, which asks for the setup token from the server log (spec §11.4).
 */
export const SetupStatus = z.object({ setupRequired: z.boolean() });
export type SetupStatus = z.infer<typeof SetupStatus>;
