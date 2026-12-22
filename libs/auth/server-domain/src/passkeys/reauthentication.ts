import {
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import { createPasskeyRepository } from '@taube-bot/auth/server-data';
import * as z from 'zod';
import { MAX_OPEN_CHALLENGES } from '../auth.constants';
import type { AuthDomainOptions } from '../auth-domain';
import type { AuthenticatedSession } from '../engine/auth-engine-adapter';

const CHALLENGE_MS = 300_000;
const GRANT_MS = 600_000;
const Assertion = z
  .object({
    type: z.literal('public-key'),
    id: z.string(),
    rawId: z.string(),
    response: z.object({
      authenticatorData: z.string(),
      clientDataJSON: z.string(),
      signature: z.string(),
    }),
  })
  .transform((value) => ({ ...value, clientExtensionResults: {} }));

interface Challenge {
  challenge: string;
  expires: number;
}

function remember<T>(map: Map<string, T>, key: string, value: T) {
  map.delete(key);
  const oldest = map.keys().next();
  if (map.size >= MAX_OPEN_CHALLENGES && !oldest.done) map.delete(oldest.value);
  map.set(key, value);
}

function verifier({ db, publicOrigin }: AuthDomainOptions) {
  const repository = createPasskeyRepository(db);
  return async (userId: string, challenge: string, body: unknown) => {
    const parsed = Assertion.safeParse(body);
    if (!parsed.success) return false;
    const key = repository.credential(parsed.data.id);
    if (key?.userId !== userId) return false;
    const result = await verifyAuthenticationResponse({
      response: parsed.data,
      expectedOrigin: publicOrigin,
      expectedRPID: new URL(publicOrigin).hostname,
      expectedChallenge: challenge,
      requireUserVerification: true,
      credential: {
        id: key.credentialID,
        publicKey: new Uint8Array(Buffer.from(key.publicKey, 'base64')),
        counter: key.counter,
      },
    }).catch(() => null);
    return (
      !!result?.verified &&
      repository.advanceCounter(key.id, key.counter, result.authenticationInfo.newCounter)
    );
  };
}

/** One pending ceremony per session. A server restart invalidates all grants. */
export function createSessionVerification(config: AuthDomainOptions) {
  const pending = new Map<string, Challenge>();
  const grants = new Map<string, number>();
  const now = () => config.clock.now().getTime();
  const verify = verifier(config);
  const repository = createPasskeyRepository(config.db);
  return {
    async options({ sessionId, userId }: AuthenticatedSession) {
      const options = await generateAuthenticationOptions({
        rpID: new URL(config.publicOrigin).hostname,
        userVerification: 'required',
        allowCredentials: repository.allowedCredentials(userId),
        timeout: CHALLENGE_MS,
      });
      remember(pending, sessionId, { challenge: options.challenge, expires: now() + CHALLENGE_MS });
      return options;
    },
    async verify({ sessionId, userId }: AuthenticatedSession, body: unknown) {
      const request = pending.get(sessionId);
      pending.delete(sessionId);
      if (!request || request.expires <= now()) return false;
      if (!(await verify(userId, request.challenge, body))) return false;
      remember(grants, sessionId, now() + GRANT_MS);
      return true;
    },
    fresh(sessionId: string) {
      return (grants.get(sessionId) ?? 0) > now();
    },
  };
}
