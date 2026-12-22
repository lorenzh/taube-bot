import { FORMAT, message } from '../testing';
import { timelineOf } from './timeline';

const kinds = (items: ReturnType<typeof timelineOf>) => items.map(({ kind }) => kind);

describe('timelineOf', () => {
  it('§11.1: puts a day label before the first message and where the day changes', () => {
    const items = timelineOf(
      [message(1), message(2), message(3, { createdAt: '2026-03-02T10:00:00.000Z' })],
      FORMAT,
    );

    expect(kinds(items)).toEqual(['day', 'message', 'message', 'day', 'message']);
  });

  it('§9.4: shows the divider of a new session where the session changes', () => {
    const items = timelineOf([message(1), message(2, { chatSessionId: 2 })], FORMAT);

    expect(kinds(items)).toEqual(['day', 'message', 'session', 'message']);
  });

  it('§9.4: shows no divider before the first loaded message, whatever its session', () => {
    const items = timelineOf([message(7, { chatSessionId: 5 })], FORMAT);

    expect(kinds(items)).toEqual(['day', 'message']);
  });

  it('§11.1: formats the time of a message in the display time zone', () => {
    const [, item] = timelineOf([message(1)], FORMAT);

    expect(item).toMatchObject({ kind: 'message', time: '11:00' });
  });
});

it('links a resumed conversation to the previous section in A-B-A order', () => {
  const rows = timelineOf([message(1), message(2, { chatSessionId: 2 }), message(3)], FORMAT);
  expect(rows.at(-2)).toMatchObject({ kind: 'session', previous: 1 });
});
