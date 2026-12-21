import * as z from 'zod';

/** Body of `/passkey/verify-authentication` and `/passkey/verify-registration`. */
const CeremonyBody = z.object({ response: z.object({ id: z.string() }) });

/** Credential ID that a ceremony request carries, if it is one. */
export function ceremonyCredentialId(body: unknown): string | undefined {
  const parsed = CeremonyBody.safeParse(body);
  return parsed.success ? parsed.data.response.id : undefined;
}
