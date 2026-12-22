import { loadAuthSecret } from '@taube-bot/auth/server-data';
import type { Database } from '@taube-bot/platform/db';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import { randomBytes } from 'node:crypto';
import { createDevices, type Devices } from './devices/devices';
import { createBetterAuth } from './engine/auth-engine';
import { toAuthEngine, type AuthEngine } from './engine/auth-engine-adapter';
import { createPasskeys, type Passkeys } from './passkeys/passkeys';
import { createSessionVerification } from './passkeys/reauthentication';
import { createSecurityLog, type SecurityLog } from './security-log/security-log';
import { createSetupTokens, type IssuedSetupToken } from './setup/setup-tokens';

const SECRET_BYTES = 32;

export interface AuthDomainOptions {
  readonly db: Database;
  readonly clock: Clock;
  /** `PUBLIC_ORIGIN` of the config. */
  readonly publicOrigin: string;
  readonly logger: Logger;
}

export interface AuthDomain {
  readonly engine: AuthEngine;
  readonly verification: ReturnType<typeof createSessionVerification>;
  readonly devices: Devices;
  readonly passkeys: Passkeys;
  readonly securityLog: SecurityLog;
  /** Spec §11.4: true while no passkey exists. */
  isSetupRequired(): boolean;
  /** At server start: while no passkey exists, writes a fresh setup token to the log. */
  announceSetupToken(): void;
}

/** Issues a setup token and records it in the security log (server start and recovery). */
export function issueSetupToken({ db, clock }: { db: Database; clock: Clock }): IssuedSetupToken {
  const issued = createSetupTokens({ db, clock }).issue();
  createSecurityLog({ db, clock }).record('setup-token-issued');
  return issued;
}

export function createAuthDomain(options: AuthDomainOptions): AuthDomain {
  const { db, clock, logger } = options;
  const securityLog = createSecurityLog({ db, clock });
  const passkeys = createPasskeys({ db, securityLog });
  const secret = loadAuthSecret(db, () => randomBytes(SECRET_BYTES).toString('base64url'));
  const betterAuth = createBetterAuth({
    ...options,
    secret,
    setupTokens: createSetupTokens({ db, clock }),
    securityLog,
    passkeys,
  });
  return {
    engine: toAuthEngine(betterAuth),
    verification: createSessionVerification(options),
    devices: createDevices({ db, clock }),
    passkeys,
    securityLog,
    isSetupRequired: () => passkeys.count() === 0,
    announceSetupToken() {
      if (passkeys.count() > 0) return;
      const { token, expiresAt } = issueSetupToken({ db, clock });
      // Spec §11.4: the setup token goes to the server log while no passkey exists.
      logger.warn('no passkey yet: register the first one with this setup token', {
        setupToken: token,
        expiresAt,
      });
    },
  };
}
