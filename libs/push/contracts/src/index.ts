import { FormatPreferences } from '@taube-bot/shared/contracts';
import * as z from 'zod';

export const PUSH_PATH = '/api/push';
export const PushTopics = z.strictObject({
  finished: z.boolean(),
  routines: z.boolean(),
  approvals: z.boolean(),
  errors: z.boolean(),
  logins: z.boolean(),
});
export type PushTopics = z.infer<typeof PushTopics>;
export const DEFAULT_TOPICS: PushTopics = {
  finished: true,
  routines: true,
  approvals: true,
  errors: true,
  logins: true,
};

// Chrome uses FCM. Never accept arbitrary network targets, ports, credentials or redirects.
const MAX_ENDPOINT_CHARS = 2048;
const PUBLIC_KEY_CHARS = 87;
const AUTH_CHARS = 22;
const base64url = (size: number) =>
  z
    .string()
    .length(size)
    .regex(/^[A-Za-z0-9_-]+$/);
const endpoint = z
  .string()
  .max(MAX_ENDPOINT_CHARS)
  .regex(/^https:\/\/fcm\.googleapis\.com\/(?:fcm\/send|wp)\/[a-zA-Z0-9_:-]+$/);
export const RemoveSubscription = z.strictObject({ endpoint });
export const PushSubscription = RemoveSubscription.extend({
  keys: z.strictObject({ p256dh: base64url(PUBLIC_KEY_CHARS), auth: base64url(AUTH_CHARS) }),
  topics: PushTopics,
  formats: FormatPreferences.strict(),
});
export type PushSubscription = z.infer<typeof PushSubscription>;
export const PushStatus = z.strictObject({ publicKey: z.string(), approvals: z.boolean() });
export type PushStatus = z.infer<typeof PushStatus>;
