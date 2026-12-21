import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  FEEDBACK_SESSION_MAX_LENGTH,
  QUEUE_CONTENT_MAX_BYTES,
  type QueueKind,
} from '@taube-bot/queue/contracts';
import {
  createQueueTestSetup,
  MIRA,
  removeQueueTestSetup,
  valueOf,
  type QueueTestSetup,
} from './queue-test-setup';
import { FEEDBACK_OVERFLOW_MARKER } from './queue-content';

let setup: QueueTestSetup;

beforeEach(() => {
  setup = createQueueTestSetup();
});

afterEach(() => removeQueueTestSetup(setup));

const utf8Bytes = (text: string) => Buffer.byteLength(text, 'utf8');

const feedback = (content: string, feedbackSession = 'chat') =>
  setup.queue.enqueueFeedback({ agentId: MIRA, feedbackSession, content });

describe('content size', () => {
  it('§2.3: accepts a message of exactly 64 KiB', () => {
    const content = 'a'.repeat(QUEUE_CONTENT_MAX_BYTES);

    expect(setup.queue.enqueue({ agentId: MIRA, kind: 'message', content }).ok).toBe(true);
  });

  it('§2.3: rejects a message over 64 KiB in UTF-8 bytes', () => {
    // Three bytes per character: the limit counts bytes, not characters.
    const content = '€'.repeat(Math.floor(QUEUE_CONTENT_MAX_BYTES / 3) + 1);

    expect(setup.queue.enqueue({ agentId: MIRA, kind: 'message', content })).toEqual({
      ok: false,
      code: 'queue.content-too-large',
    });
  });

  it('§2.3: a joined end that does not fit keeps the first part and adds a marker line', () => {
    const first = 'a'.repeat(QUEUE_CONTENT_MAX_BYTES - 100);
    valueOf(feedback(first));

    const joined = valueOf(feedback('b'.repeat(200)));
    const again = valueOf(feedback('c'));

    expect(joined.content).toBe(`${first}\n\n${FEEDBACK_OVERFLOW_MARKER}`);
    expect(again.content).toBe(joined.content);
  });

  it('§2.3: the marker replaces the end of a first part that leaves no room for it', () => {
    valueOf(feedback('a'.repeat(QUEUE_CONTENT_MAX_BYTES)));

    const joined = valueOf(feedback('b'));

    expect(joined.content.endsWith(`\n\n${FEEDBACK_OVERFLOW_MARKER}`)).toBe(true);
    expect(utf8Bytes(joined.content)).toBeLessThanOrEqual(QUEUE_CONTENT_MAX_BYTES);
  });
});

describe('input checks', () => {
  it(`§2.3: rejects a feedback session over ${FEEDBACK_SESSION_MAX_LENGTH} characters`, () => {
    expect(feedback('tests done', 's'.repeat(FEEDBACK_SESSION_MAX_LENGTH + 1))).toEqual({
      ok: false,
      code: 'queue.invalid-feedback-session',
    });
  });

  it('§2.3: enqueue does not make subagent entries; only enqueueFeedback does', () => {
    // A caller in plain JavaScript or a cast gets past the type.
    const kind = 'subagent' as QueueKind as 'message';

    expect(setup.queue.enqueue({ agentId: MIRA, kind, content: 'tests done' })).toEqual({
      ok: false,
      code: 'queue.invalid-kind',
    });
  });
});
