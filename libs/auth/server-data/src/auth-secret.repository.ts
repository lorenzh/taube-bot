import type { Database } from '@taube-bot/platform/db';
import { eq } from 'drizzle-orm';
import { authSecret } from './auth-secret.schema';

const SECRET_ROW = 'better-auth';

/** Returns the stored Better Auth secret; on the first start stores `generate()` first. */
export function loadAuthSecret(db: Database, generate: () => string): string {
  const stored = db.select().from(authSecret).where(eq(authSecret.id, SECRET_ROW)).get();
  if (stored !== undefined) return stored.secret;
  const secret = generate();
  db.insert(authSecret).values({ id: SECRET_ROW, secret }).run();
  return secret;
}
