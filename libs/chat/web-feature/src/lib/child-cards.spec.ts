import { message } from '../testing';
import { Subagent } from '@taube-bot/chat/contracts';
import { TaubeSessionId } from '@taube-bot/shared/contracts';
import { cardsByMessage } from './child-cards';
it('§11.1: places each child under its own answer in a continued session, skipping unknown parents', () => {
  const main = TaubeSessionId.parse('main');
  const answer = { ...message(1), role: 'agent' as const, taubeSessionId: main };
  const child = Subagent.parse({
    id: 'c',
    grandchild: false,
    parentId: main,
    title: 'Research',
    startedAt: answer.createdAt,
    endedAt: null,
    status: 'running',
    target: 'worker',
    model: null,
    effort: null,
    requestId: null,
    lastEvent: '',
    prompt: null,
    result: null,
  });
  const nested = { ...child, id: 'n', grandchild: true, parentId: 'c' };
  const cards = cardsByMessage(
    [
      { ...answer, id: 1, createdAt: '2020-01-01T00:00:00Z' },
      { ...answer, id: 2 },
    ],
    [nested, child, { ...child, id: 'u', parentId: null }],
  );
  expect([...cards]).toEqual([[2, [child, nested]]]);
});
