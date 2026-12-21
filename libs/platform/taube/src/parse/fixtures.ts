// Synthetic samples in the shape of the real Taube output (0.8.1-next.270, local test adapter).
// Only spec files import this.

const SESSION_A = '00000000-0000-4000-8000-0000000000a1';
const SESSION_B = '00000000-0000-4000-8000-0000000000b2';
export const SESSION_IDS = { a: SESSION_A, b: SESSION_B };
export const REQUEST_IDS = {
  a: '00000000-0000-4000-8000-0000000000c1',
  b: '00000000-0000-4000-8000-0000000000c2',
};

export function sessionRecord(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: SESSION_A,
    requestId: REQUEST_IDS.a,
    acpSessionId: 'acp-session-1',
    target: 'codex',
    targetId: 'codex',
    cwd: '/workspace',
    dispatcher: 'taube-bot:research',
    caller: { host: 'taube-bot', conversationId: 'research', source: 'provided' },
    status: 'completed',
    startedAt: '2026-12-21T08:00:00.000Z',
    finishedAt: '2026-12-21T08:00:05.000Z',
    exitCode: 0,
    selection: {
      requested: { model: null, effort: null },
      confirmed: { model: 'synthetic-model', effort: 'high' },
    },
    sessionMode: { requested: 'workspace-write', applied: 'workspace-write' },
    ...overrides,
  };
}

export const json = (value: unknown): string => JSON.stringify(value);

export const receipt = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  sessionId: SESSION_B,
  queue: { pool: 'local', position: 1 },
  resumedFromSessionId: SESSION_A,
  requestId: REQUEST_IDS.b,
  target: 'codex',
  dispatcher: 'taube-bot:research',
  status: 'registered',
  resultFile: null,
  resultFileSource: null,
  ...overrides,
});

export const turn = {
  number: 1,
  startedAt: '2026-12-21T08:00:00.100Z',
  prompt: 'Say hello\n',
  response: 'Hello\n',
  omittedEvents: 0,
  status: 'completed',
  firstOutputAt: '2026-12-21T08:00:01.000Z',
  finishedAt: '2026-12-21T08:00:02.000Z',
  stopReason: 'end_turn',
  events: [{ type: 'text', at: '2026-12-21T08:00:01.000Z', text: 'Hello\n' }],
};

export const snapshotFields = {
  sessionId: SESSION_A,
  available: true,
  turns: [turn],
};

export const deltaLines = {
  snapshot: { type: 'snapshot', seq: 0, ...snapshotFields, turns: [] },
  turn: {
    type: 'turn',
    seq: 1,
    turn: { number: 1, startedAt: turn.startedAt, prompt: turn.prompt, status: 'running' },
  },
  text: {
    type: 'text',
    seq: 2,
    turn: 1,
    index: 0,
    at: turn.startedAt,
    responseAppend: 'Hel',
    append: 'Hel',
  },
  textMore: { type: 'text', seq: 3, turn: 1, index: 0, responseAppend: 'lo\n', append: 'lo\n' },
  event: {
    type: 'event',
    seq: 4,
    turn: 1,
    index: 1,
    event: {
      type: 'tool',
      toolCallId: 'call-1',
      title: 'Read file',
      kind: 'read',
      status: 'completed',
      startedAt: turn.startedAt,
      finishedAt: turn.finishedAt,
    },
  },
  turnEnd: {
    type: 'turn_end',
    seq: 5,
    turn: 1,
    status: 'completed',
    finishedAt: turn.finishedAt,
    stopReason: 'end_turn',
    finalResponse: 'Hello\n',
  },
  session: { type: 'session', seq: 6, status: 'completed', available: true },
};

export const surfacesOutput = {
  targets: [
    {
      id: 'codex',
      profile: 'codex',
      availability: 'installed',
      available: true,
      currentModelId: 'synthetic-model',
      modeIds: ['read-only', 'workspace-write', 'full-access'],
      effortIds: ['low', 'high'],
      modelIds: ['synthetic-model', 'synthetic-mini'],
    },
  ],
};
