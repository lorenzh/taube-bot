import { describe, expect, it } from 'bun:test';
import { AUDIT_ERROR } from '@taube-bot/audit/contracts';
import { createQueryBundler, openAuditLog } from '@taube-bot/audit/server-domain';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { err } from '@taube-bot/shared/contracts';
import { createVaultCipher } from './crypto/vault-cipher';
import { openVault } from './open-vault';
import {
  CANARY,
  githubEntry,
  migratedDatabase,
  setValuesAsApp,
  TEST_KEY,
  TEST_START,
} from './testing';

describe('openVault', () => {
  it('§6: a change whose audit event is refused is rolled back', () => {
    const db = migratedDatabase();
    const clock = createManualClock(TEST_START);
    const realAudit = openAuditLog({ db, clock });
    const logger = createLogger({ level: 'error', clock, write: () => undefined });
    const refusingValueSet = {
      ...realAudit,
      append: (event: Parameters<typeof realAudit.append>[0]) =>
        event.type === 'value-set' ? err(AUDIT_ERROR.invalidEvent) : realAudit.append(event),
    };
    const vault = openVault({
      db,
      cipher: createVaultCipher(TEST_KEY),
      audit: refusingValueSet,
      queries: createQueryBundler({ audit: realAudit, clock, logger }),
      clock,
      agentExists: () => true,
    });
    const entry = vault.user.create(githubEntry());
    if (!entry.ok) throw new Error(entry.code);

    expect(() => setValuesAsApp(vault, entry.value.id, { pat: CANARY })).toThrow(
      'audit refused a vault event: audit.invalid-event',
    );
    expect(vault.user.get(entry.value.id)).toMatchObject({
      value: { state: 'requested', secretFields: [{ isSet: false }] },
    });
  });
});
