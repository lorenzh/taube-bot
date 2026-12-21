import type { Database } from '@taube-bot/platform/db';
import { PushSubscription } from '@taube-bot/push/contracts';
import { pushRepository } from '@taube-bot/push/server-data';
import { generateVAPIDKeys, generateRequestDetails, type VapidKeys } from 'web-push';
import { notification, type PushEvent, type PushNotify } from './notification';
export type { PushNotify, PushEvent } from './notification';

type Vapid = VapidKeys & { subject: string };
type Payload = NonNullable<ReturnType<typeof notification>>;
export type PushSend = (
  device: PushSubscription,
  payload: Payload,
  vapid: Vapid,
) => Promise<number>;
const DEAD = [404, 410];
const TIMEOUT_MS = 10000;
const MAX_PENDING = 64;
export const encryptedRequest = (device: PushSubscription, payload: Payload, vapid: Vapid) =>
  generateRequestDetails(device, JSON.stringify(payload), {
    vapidDetails: vapid,
    contentEncoding: 'aes128gcm',
  });
const sendPush: PushSend = async (device, payload, vapid) => {
  const { headers, body, endpoint } = encryptedRequest(device, payload, vapid);
  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    redirect: 'error',
  });
  await response.body?.cancel();
  return response.status;
};
interface Setup {
  db: Database;
  subject: string;
  send?: PushSend;
  onFailure?: () => void;
}

export function createPush({ db, subject, send = sendPush, onFailure = () => undefined }: Setup) {
  const repo = pushRepository(db);
  const vapid = { subject, ...repo.keys(generateVAPIDKeys) };
  let pending = 0;
  const deliver = async (event: PushEvent) => {
    await Promise.all(
      repo.list().map(async ({ id, device }) => {
        const sub = PushSubscription.parse(device);
        const payload = notification(event, sub);
        if (!payload) return;
        if (pending >= MAX_PENDING) return onFailure();
        pending++;
        try {
          const status = await send(sub, payload, vapid);
          if (DEAD.includes(status)) repo.expire(id);
          else if (status >= 400) onFailure();
        } catch {
          // Never log a provider error: it can contain a subscription URL, keys and payload.
          onFailure();
        } finally {
          pending--;
        }
      }),
    );
  };
  const notify: PushNotify = (event) => void deliver(event).catch(onFailure);
  return {
    status: () => ({
      publicKey: vapid.publicKey,
      approvals: repo.list().some(({ device }) => device.topics.approvals),
    }),
    save: repo.save,
    remove: repo.remove,
    notify,
    deliver,
  };
}
export type PushService = ReturnType<typeof createPush>;
