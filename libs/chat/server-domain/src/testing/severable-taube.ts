import { ok } from '@taube-bot/shared/contracts';
import type { ChatTaube } from '../chat-dependencies';

const forever = new Promise<never>(() => undefined);

async function* untilSevered<Item>(items: AsyncIterable<Item>, severed: () => boolean) {
  for await (const item of items) {
    if (severed()) await forever;
    yield item;
  }
}

/**
 * The chat's Taube calls of one server process. `sever()` is the process dying: from then
 * on no call of it returns and no stream of it yields again, as for the fake's `disconnect`,
 * while Taube's runs and the commands it started go on in the container.
 */
export function severableTaube(taube: ChatTaube) {
  let severed = false;
  const isSevered = () => severed;
  const guard = async <Value>(call: () => Promise<Value>): Promise<Value> => {
    if (severed) return forever;
    const value = await call();
    return severed ? forever : value;
  };
  const guarded: ChatTaube = {
    dispatchNew: (input) => guard(() => taube.dispatchNew(input)),
    dispatchFollowUp: (input) => guard(() => taube.dispatchFollowUp(input)),
    waitForSession: (call) => guard(() => taube.waitForSession(call)),
    stopSession: (call) => guard(() => taube.stopSession(call)),
    listSessions: (call) => guard(() => taube.listSessions(call)),
    watchDeltas: async (call, signal) => {
      const opened = await guard(() => taube.watchDeltas(call, signal));
      if (!opened.ok) return opened;
      return ok({ ...opened.value, items: untilSevered(opened.value.items, isSevered) });
    },
  };
  return {
    taube: guarded,
    sever: () => {
      severed = true;
    },
  };
}
