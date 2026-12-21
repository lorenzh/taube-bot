import { expect, it } from 'bun:test';
import { PushSubscription, DEFAULT_TOPICS } from './index';
import { DEFAULT_FORMAT_PREFERENCES } from '@taube-bot/shared/contracts';
const device = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/test:sample',
  keys: { auth: 'a'.repeat(22), p256dh: 'B'.repeat(87) },
  topics: DEFAULT_TOPICS,
  formats: DEFAULT_FORMAT_PREFERENCES,
};
it('§11.6: accepts Chrome endpoints and valid device preferences', () => {
  expect(PushSubscription.safeParse(device).success).toBe(true);
  expect(PushSubscription.safeParse({ ...device, keys: { auth: 'x', p256dh: 'x' } }).success).toBe(
    false,
  );
  expect(PushSubscription.safeParse({ ...device, topics: {} }).success).toBe(false);
});
it.each([
  'http://fcm.googleapis.com/fcm/send/x',
  'https://localhost/a',
  'https://fcm.googleapis.com@localhost/fcm/send/x',
  'https://fcm.googleapis.com/fcm/send/..',
  'https://fcm.googleapis.com/fcm/send/' + 'x'.repeat(3000),
])('§11.6: refuses unsafe or oversized endpoints', (endpoint) => {
  expect(PushSubscription.safeParse({ ...device, endpoint }).success).toBe(false);
});
