import { createManualClock } from '@taube-bot/platform/server-kit';
import { openContext } from '../context/service';
import { freshDatabase, openChatOn, START } from './chat-test-setup';
import { createFakeTaube } from './fake-taube';
import type { ChatTaube } from '../chat-dependencies';

export function fixture() {
  const database = freshDatabase();
  const clock = createManualClock(START);
  const fake = createFakeTaube();
  const context = openContext({
    db: database.db,
    now: () => clock.now(),
    instructions: () => ({
      global: 'General instructions',
      agent: 'Local instructions',
      backend: 'codex',
    }),
    running: (id) => {
      const state = instance.chat.state(id);
      if (!state.ok) return;
      return {
        runningRequestId: state.value.runningRequestId,
        runningSessionId: state.value.runningSessionId ?? null,
      };
    },
  });
  const tools: boolean[] = [];
  const taube: ChatTaube = {
    ...fake.taube,
    dispatchNew(req) {
      tools.push('memoryTools' in req && req.memoryTools === true);
      return fake.taube.dispatchNew(req);
    },
    dispatchFollowUp(req) {
      tools.push('memoryTools' in req && req.memoryTools === true);
      return fake.taube.dispatchFollowUp(req);
    },
  };
  const instance = openChatOn({ ...database, clock, taube }, { context });
  return { ...instance, fake, clock, context, tools };
}
