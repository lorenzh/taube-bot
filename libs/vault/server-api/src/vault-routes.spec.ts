import { beforeEach, describe, expect, it } from 'bun:test';
import { VaultEntry } from '@taube-bot/vault/contracts';
import {
  CANARY,
  createTestVault,
  githubEntry,
  RESEARCH,
  type TestVault,
} from '@taube-bot/vault/server-domain/testing';
import type { MiddlewareHandler } from 'hono';
import {
  createVaultRoutes,
  createVaultUnavailableRoutes,
  VAULT_BODY_MAX_BYTES,
} from './vault-routes';

const allowAll: MiddlewareHandler = (_c, next) => next();
const refuseAll: MiddlewareHandler = (c) =>
  Promise.resolve(c.json({ code: 'auth.unauthenticated' }, 401));

let t: TestVault;

beforeEach(() => {
  t = createTestVault();
});

function send(method: string, path: string, body?: unknown, guard = allowAll) {
  const init = body === undefined ? { method } : { method, body: JSON.stringify(body) };
  return createVaultRoutes({ vault: t.vault.user, guard }).request(path, init);
}

async function created(): Promise<VaultEntry> {
  const response = await send('POST', '/', githubEntry());
  return VaultEntry.parse(await response.json());
}

async function createdId(): Promise<string> {
  return (await created()).id;
}

describe('/api/vault', () => {
  it('§11.4: refuses every request without a session', async () => {
    const response = await send('GET', '/', undefined, refuseAll);

    expect(response.status).toBe(401);
  });

  it('§5.2: the user creates an entry; it starts requested', async () => {
    const response = await send('POST', '/', githubEntry());

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ name: 'github', state: 'requested' });
  });

  it('§5.1 rule 4: values can be set but no answer ever carries one', async () => {
    const { id, rulesHash } = await created();

    const set = await send('PUT', `/${id}/values`, { rulesHash, values: { pat: CANARY } });
    const answers = [
      await set.text(),
      await (await send('GET', '/')).text(),
      await (await send('GET', `/${id}`)).text(),
    ];

    expect(set.status).toBe(200);
    expect(JSON.parse(answers[0] ?? '')).toMatchObject({ state: 'set' });
    expect(answers.join('\n')).not.toContain(CANARY);
    expect((await send('GET', `/${id}/values`)).status).toBe(404);
  });

  it('§5.2: assigns, revokes, rejects and deletes', async () => {
    const id = await createdId();

    expect(await (await send('PUT', `/${id}/assignments/${RESEARCH}`)).json()).toMatchObject({
      assignedTo: [RESEARCH],
    });
    expect(await (await send('DELETE', `/${id}/assignments/${RESEARCH}`)).json()).toMatchObject({
      assignedTo: [],
    });
    expect(await (await send('POST', `/${id}/reject`)).json()).toMatchObject({
      state: 'rejected',
    });
    expect((await send('DELETE', `/${id}`)).status).toBe(204);
    expect(await (await send('GET', `/${id}`)).json()).toEqual({ code: 'vault.not-found' });
  });

  it('§5.2: setting a value under rules that changed since the app read them is a conflict', async () => {
    const { id, rulesHash } = await created();
    await send('PATCH', `/${id}`, { host: 'api.github.com' });

    const response = await send('PUT', `/${id}/values`, { rulesHash, values: { pat: CANARY } });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: 'vault.rules-changed' });
  });

  it('answers a refused change with its code', async () => {
    const id = await createdId();

    const response = await send('PATCH', `/${id}`, { programs: ['gh', 'bash'] });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: 'vault.interpreter-needs-confirmation' });
  });

  it('refuses a body that does not match the schema', async () => {
    const response = await send('POST', '/', { ...githubEntry(), values: { pat: CANARY } });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: 'shared.invalid-input' });
  });

  it('refuses a body over the cap whole', async () => {
    const id = await createdId();
    const body = 'x'.repeat(VAULT_BODY_MAX_BYTES + 1);

    const response = await createVaultRoutes({ vault: t.vault.user, guard: allowAll }).request(
      `/${id}/values`,
      { method: 'PUT', body, headers: { 'content-length': String(body.length) } },
    );

    expect(response.status).toBe(413);
  });

  it('marks every answer as not to be cached', async () => {
    expect((await send('GET', '/')).headers.get('cache-control')).toBe('no-store');
  });
});

describe('createVaultUnavailableRoutes', () => {
  it('§5.4: without vault.key every call answers vault.key-missing', async () => {
    const response = await createVaultUnavailableRoutes(allowAll).request('/', { method: 'GET' });

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ code: 'vault.key-missing' });
  });
});
