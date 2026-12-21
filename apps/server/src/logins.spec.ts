import { it, expect } from 'bun:test';
import { createVaultCipher } from '@taube-bot/vault/server-domain';
import { loginCipher, rotation } from './logins';
import { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';

it('§11.7: opens the login only with its original vault key and refuses tampering', () => {
  const cipher = loginCipher(createVaultCipher(new Uint8Array(32).fill(1)));
  const token = 'synthetic-code';
  const bytes = cipher.seal(token);
  expect(bytes.includes(token)).toBe(false);
  expect(cipher.open(bytes)).toBe(token);
  expect(loginCipher(createVaultCipher(new Uint8Array(32).fill(2))).open(bytes)).toBeUndefined();
  bytes[0] = 0;
  expect(cipher.open(bytes)).toBeUndefined();
});

it('§3.3: rotating credentials waits for turns, sub-agents and vault runs to finish', () => {
  const id = AgentId.parse('writer');
  const stopped: string[] = [];
  const pending = rotation((agent) => stopped.push(agent));
  pending.mark(id);
  const ready = { state: 'ready', startId: 1, subagents: [], vaultRuns: 0 } as const;
  pending.status(id, { ...ready, state: 'working' });
  pending.status(id, { ...ready, subagents: [TaubeSessionId.parse('synthetic')] });
  pending.status(id, { ...ready, vaultRuns: 1 });
  expect(stopped).toEqual([]);
  pending.status(id, ready);
  pending.status(id, ready);
  expect(stopped).toEqual([id]);
});
