import { eq } from 'drizzle-orm';
import type { Database } from '@taube-bot/platform/db';
import type { PushSubscription } from '@taube-bot/push/contracts';
import { subscriptions, vapidKeys } from './push.schema';

const MAX_DEVICES = 64;
interface Keys {
  publicKey: string;
  privateKey: string;
}
export function pushRepository(db: Database) {
  const list = () => db.select().from(subscriptions).all();
  const remove = (endpoint: string) =>
    db.delete(subscriptions).where(eq(subscriptions.endpoint, endpoint)).run();
  return {
    list,
    remove,
    keys(create: () => Keys): Keys {
      const current = db.select().from(vapidKeys).get();
      if (current) return { publicKey: current.publicKey, privateKey: current.privateKey };
      const keys = create();
      db.insert(vapidKeys)
        .values({ id: 1, ...keys })
        .run();
      return keys;
    },
    // A fresh ID lets a late push response remove only the version it addressed.
    save(device: PushSubscription) {
      return db.transaction((tx) => {
        tx.delete(subscriptions).where(eq(subscriptions.endpoint, device.endpoint)).run();
        if (tx.select().from(subscriptions).all().length >= MAX_DEVICES) return false;
        tx.insert(subscriptions).values({ endpoint: device.endpoint, device }).run();
        return true;
      });
    },
    expire: (id: number) => db.delete(subscriptions).where(eq(subscriptions.id, id)).run(),
  };
}
