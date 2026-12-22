import { expect, it } from 'bun:test';
import { createECDH, randomBytes } from 'node:crypto';
import { RequestId, AgentId, DEFAULT_FORMAT_PREFERENCES } from '@taube-bot/shared/contracts';
import { DEFAULT_TOPICS } from '@taube-bot/push/contracts';
import { createPush, encryptedRequest, type PushSend } from './index';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';
const keys = {
  p256dh: createECDH('prime256v1').generateKeys().toString('base64url'),
  auth: randomBytes(16).toString('base64url'),
};
const device = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/synthetic',
  keys,
  topics: DEFAULT_TOPICS,
  formats: DEFAULT_FORMAT_PREFERENCES,
};
function setup(send: PushSend) {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: join(import.meta.dir, '../../../../migrations') });
  const open = () => createPush({ db, subject: 'https://bot.example.org', send });
  return { service: open(), open };
}
it('§11.6: chooses topics, localizes per device, and persists the VAPID key', async () => {
  const bodies: string[] = [];
  const { service, open } = setup(async (_sub, payload) => {
    bodies.push(payload.notification.body);
    return 201;
  });
  expect(service.status().approvals).toBe(false);
  service.save(device);
  service.save({
    ...device,
    endpoint: device.endpoint + 'En',
    topics: { ...DEFAULT_TOPICS, routines: false },
    formats: { ...device.formats, language: 'en' },
  });
  const other = open();
  expect(other.status()).toEqual({ publicKey: service.status().publicKey, approvals: true });
  await other.deliver({
    kind: 'loginExpired',
    agentId: AgentId.parse('writer'),
    agentName: 'Example',
    backend: 'Test',
  });
  expect(bodies).toContain('Login für Test abgelaufen');
  expect(bodies).toContain('Login for Test expired');
  await other.deliver({
    kind: 'routine',
    agentId: AgentId.parse('writer'),
    agentName: 'Example',
    text: '🌳'.repeat(101),
  });
  expect(bodies).toHaveLength(3);
  expect(bodies[2]).toBe('🌳'.repeat(100));
});
it.each([404, 410, 503])('§11.6: removes only dead subscriptions (%d)', async (status) => {
  const { service } = setup(async () => status);
  service.save(device);
  await service.deliver({
    kind: 'proposal',
    agentId: AgentId.parse('writer'),
    agentName: 'Example',
  });
  expect(service.status().approvals).toBe(status === 503);
});
it('§11.6: a late 410 cannot remove a refreshed device', async () => {
  const pending = Promise.withResolvers<number>();
  const { service } = setup(() => pending.promise);
  service.save(device);
  const delivered = service.deliver({
    kind: 'vault',
    agentId: AgentId.parse('writer'),
    agentName: 'Example',
  });
  service.save({ ...device, topics: { ...DEFAULT_TOPICS, routines: false } });
  pending.resolve(410);
  await delivered;
  expect(service.status().approvals).toBe(true);
});
it('§11.6: the provider receives a signed request with an encrypted payload', async () => {
  let tested = false;
  const { service } = setup(async (sub, payload, vapid) => {
    const request = encryptedRequest(sub, payload, vapid);
    expect(request.body?.includes('synthetic-message')).toBe(false);
    expect(request.headers['Content-Encoding']).toBe('aes128gcm');
    expect(request.headers['Authorization']).toMatch(/^vapid /);
    tested = true;
    return 201;
  });
  service.save(device);
  await service.deliver({
    kind: 'notify',
    agentId: AgentId.parse('writer'),
    agentName: 'Example',
    text: 'synthetic-message',
  });
  expect(tested).toBe(true);
});

it('§11.6: a click opens the chat by stable ID, regardless of notification text or display name', async () => {
  const links: string[] = [];
  const { service } = setup(async (_sub, { notification }) => {
    const action = notification.data.onActionClick.default;
    expect(action.operation).toBe('navigateLastFocusedOrOpen');
    links.push(action.url);
    return 201;
  });
  service.save(device);
  const agent = { agentId: AgentId.parse('writer-2'), agentName: 'Renamed / agent' };
  await service.deliver({ ...agent, kind: 'finished' });
  await service.deliver({ ...agent, kind: 'notify', text: 'https://example.org/' });
  await service.deliver({ ...agent, kind: 'routine', text: 'result' });
  await service.deliver({ ...agent, kind: 'vault' });
  await service.deliver({ ...agent, kind: 'loginExpired', backend: 'codex' });
  await service.deliver({ ...agent, kind: 'startFailed', cause: 'container' });
  expect(links).toEqual(Array(6).fill('/agents/writer-2'));
  for (const kind of ['finished', 'routine'] as const) {
    await service.deliver({
      ...agent,
      kind,
      text: 'example',
      requestId: RequestId.parse('answer-1'),
    });
    expect(links.at(-1)).toBe('/agents/writer-2?request=answer-1');
  }
});

it('§11.6: non-chat and malformed destinations stay on fixed local pages', async () => {
  const links: string[] = [];
  const { service } = setup(async (_sub, { notification }) => {
    links.push(notification.data.onActionClick.default.url);
    return 201;
  });
  service.save(device);
  await service.deliver({
    kind: 'finished',
    agentId: AgentId.parse('../outside?foo'),
    agentName: 'Example',
  });
  await service.deliver({
    kind: 'startFailed',
    agentName: 'Example',
    cause: 'session-mode-missing',
  });
  await service.deliver({ kind: 'backupFailed' });
  await service.deliver({ kind: 'launcherFailed' });
  expect(links).toEqual(['/', '/logins', '/settings?area=server', '/settings?area=server']);
});
it('§11.6: pairs the agent name with local app artwork and a monochrome badge', async () => {
  const messages: unknown[] = [];
  const { service } = setup(async (_sub, { notification }) => {
    messages.push(notification);
    return 201;
  });
  service.save(device);
  await service.deliver({
    kind: 'proposal',
    agentId: AgentId.parse('writer'),
    agentName: 'Writer',
  });
  expect(messages).toEqual([
    expect.objectContaining({
      title: 'Writer',
      icon: '/icons/taube-bot-192.png',
      badge: '/icons/taube-bot-badge-96.png',
    }),
  ]);
});
