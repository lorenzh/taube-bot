import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import * as z from 'zod';

const hasChallenge = (value: unknown): boolean =>
  typeof value === 'object' &&
  value !== null &&
  typeof Reflect.get(value, 'challenge') === 'string';

/**
 * The options of a ceremony come from Better Auth, which builds them with SimpleWebAuthn;
 * the browser library validates the rest. The app checks only that there is a challenge.
 */
export const CreationOptions = z.custom<PublicKeyCredentialCreationOptionsJSON>(hasChallenge);
export const RequestOptions = z.custom<PublicKeyCredentialRequestOptionsJSON>(hasChallenge);
