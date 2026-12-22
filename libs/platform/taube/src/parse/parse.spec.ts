import { TAUBE_ERROR } from '../error-codes.constants';
import { describe, expect, it } from 'bun:test';
import { parseDeltaLine } from './deltas';
import { parseEffectiveConfig } from './effective-config';
import {
  deltaLines,
  json,
  receipt,
  REQUEST_IDS,
  SESSION_IDS,
  sessionRecord,
  snapshotFields,
  surfacesOutput,
} from './fixtures';
import { parseDispatchReceipt, parseStopReceipt } from './receipts';
import { parseSessionEventLine } from './session-events';
import { parseSessionList, parseWaitedSessions } from './sessions';
import { parseSurface } from './surfaces';
import { parseTurnsSnapshot } from './turns';

describe('dispatch receipt', () => {
  it('§10.2: reads the Taube ID of a registered run and the session it continues', () => {
    const parsed = parseDispatchReceipt(json(receipt()));

    expect(parsed).toMatchObject({
      ok: true,
      value: {
        sessionId: SESSION_IDS.b,
        resumedFromSessionId: SESSION_IDS.a,
        requestId: REQUEST_IDS.b,
        status: 'registered',
      },
    });
  });

  it('§10.2: refuses a receipt without a session ID', () => {
    expect(parseDispatchReceipt(json({ status: 'registered' }))).toEqual({
      ok: false,
      code: TAUBE_ERROR.invalidOutput,
    });
  });

  it('§10.2: reads the receipt of sessions stop, also for a lost owner', () => {
    expect(parseStopReceipt(json({ sessionId: SESSION_IDS.a, status: 'stopping' }))).toMatchObject({
      ok: true,
      value: { status: 'stopping' },
    });
    expect(parseStopReceipt(json({ sessionId: SESSION_IDS.a, status: 'interrupted' })).ok).toBe(
      true,
    );
  });
});

describe('session records', () => {
  it('§2.4: reads sessions list and drops the hint about other callers', () => {
    const stdout = json({ sessions: [sessionRecord()], outOfScope: { sessions: 3, remote: 0 } });

    const parsed = parseSessionList(stdout);

    expect(parsed.ok && parsed.value.map(({ id, status }) => [id, status])).toEqual([
      [SESSION_IDS.a, 'completed'],
    ]);
  });

  it('§2.4: an empty list is a valid answer', () => {
    expect(
      parseSessionList(json({ sessions: [], outOfScope: { sessions: 0, remote: 0 } })),
    ).toEqual({
      ok: true,
      value: [],
    });
  });

  it('§2.4: a session that failed carries its failure code and message', () => {
    const stdout = json({
      sessions: [
        sessionRecord({
          status: 'failed',
          exitCode: 1,
          error: 'no mode',
          failure: { code: 'mode_unavailable' },
        }),
      ],
    });

    const parsed = parseSessionList(stdout);

    expect(parsed.ok && parsed.value[0]).toMatchObject({
      failure: { code: 'mode_unavailable' },
      error: 'no mode',
    });
  });

  it('§2.4: keeps fields it does not read, as the contract tells readers to ignore, not drop, them', () => {
    const parsed = parseSessionList(json({ sessions: [sessionRecord({ futureField: 1 })] }));

    expect(parsed.ok && parsed.value[0]).toHaveProperty('futureField', 1);
  });

  it('§10.3: refuses a status of a newer Taube release instead of mistyping it', () => {
    expect(parseSessionList(json({ sessions: [sessionRecord({ status: 'paused' })] })).ok).toBe(
      false,
    );
  });

  it('§10.2: wait returns the answer of a finished sub-agent', () => {
    const result = { turnNumber: 1, source: 'final', text: 'All done\n' };
    const stdout = json({ sessions: [sessionRecord({ result, turnNumber: 1 })] });

    const parsed = parseWaitedSessions(stdout);

    expect(parsed.ok && parsed.value[0]).toMatchObject({ result, turnNumber: 1 });
  });

  it('§9.4: wait reads a run without a turn, like a follow-up whose session did not load', () => {
    const stdout = json({
      sessions: [
        sessionRecord({
          status: 'failed',
          exitCode: 1,
          failure: { code: 'load_unsupported' },
          turnNumber: null,
          result: null,
        }),
      ],
    });

    const parsed = parseWaitedSessions(stdout);

    expect(parsed.ok && parsed.value[0]).toMatchObject({ turnNumber: null, result: null });
  });

  it('§10.2: wait gives no answer for an interrupted sub-agent', () => {
    const stdout = json({
      sessions: [sessionRecord({ status: 'interrupted', exitCode: 130, result: null })],
    });

    const parsed = parseWaitedSessions(stdout);

    expect(parsed.ok && parsed.value[0]).toMatchObject({ status: 'interrupted', result: null });
  });
});

describe('surfaces', () => {
  it('§10.2: reads models, efforts and modes of a backend', () => {
    expect(parseSurface(json(surfacesOutput), 'codex')).toEqual({
      ok: true,
      value: {
        modelIds: ['synthetic-model', 'synthetic-mini'],
        effortIds: ['low', 'high'],
        modeIds: ['read-only', 'workspace-write', 'full-access'],
        modelError: null,
      },
    });
  });

  it('§10.2: a backend without a login advertises nothing and says why', () => {
    const stdout = json({
      targets: [
        {
          id: 'grok',
          modelIds: null,
          effortIds: null,
          modeIds: null,
          modelError: 'Authentication required.',
        },
      ],
    });

    expect(parseSurface(stdout, 'grok')).toEqual({
      ok: true,
      value: {
        modelIds: null,
        effortIds: null,
        modeIds: null,
        modelError: 'Authentication required.',
      },
    });
  });

  it('§10.2: an answer without the probed backend is invalid', () => {
    expect(parseSurface(json(surfacesOutput), 'claude').ok).toBe(false);
  });
});

describe('effective configuration', () => {
  it('§10: reads permission mode, allowances and session mode', () => {
    const allow = ['read', 'edit'];
    const stdout = json({
      target: 'codex',
      values: { permissionMode: 'deny', allow, sessionMode: 'workspace-write', model: null },
    });

    expect(parseEffectiveConfig(stdout)).toEqual({
      ok: true,
      value: { permissionMode: 'deny', allow, sessionMode: 'workspace-write' },
    });
  });
});

describe('turns snapshot', () => {
  it('§9.4: reads the turns of a session with their final text', () => {
    const parsed = parseTurnsSnapshot(json(snapshotFields));

    expect(parsed.ok && parsed.value.turns[0]).toMatchObject({ number: 1, response: 'Hello\n' });
  });
});

describe('delta lines', () => {
  it('refuses incomplete tool events but accepts unknown variants', () => {
    const line = deltaLines.event;
    expect(parseDeltaLine(json({ ...line, event: { type: 'tool' } })).ok).toBe(false);
    expect(parseDeltaLine(json({ ...line, event: { type: 'future' } })).ok).toBe(true);
  });
  it.each(Object.entries(deltaLines))('§9.4: reads a %s line', (_name, line) => {
    const parsed = parseDeltaLine(json(line));

    expect(parsed).toMatchObject({
      ok: true,
      value: { seq: line.seq, delta: { type: line.type } },
    });
  });

  it('§9.4: skips a line type a later Taube release adds, and still reads its sequence number', () => {
    expect(parseDeltaLine(json({ type: 'future_kind', seq: 7 }))).toEqual({
      ok: true,
      value: { seq: 7, delta: undefined },
    });
  });

  it('§9.4: refuses a text line without its text', () => {
    expect(parseDeltaLine(json({ type: 'text', seq: 1, turn: 1, index: 0 })).ok).toBe(false);
  });

  it('§9.4: refuses a line that is not JSON', () => {
    expect(parseDeltaLine('taube: stopping')).toEqual({
      ok: false,
      code: TAUBE_ERROR.invalidOutput,
    });
  });
});

describe('watch lines', () => {
  it('§2.4: reads a snapshot and a status change of sessions watch', () => {
    const snapshot = parseSessionEventLine(json({ type: 'snapshot', sessions: [sessionRecord()] }));
    const status = parseSessionEventLine(
      json({ type: 'status', session: sessionRecord({ status: 'running' }) }),
    );

    expect(snapshot).toMatchObject({ ok: true, value: { type: 'snapshot' } });
    expect(status).toMatchObject({
      ok: true,
      value: { type: 'status', session: { status: 'running' } },
    });
  });

  it('§2.4: reads caller activity and skips line types it does not know', () => {
    const progress = parseSessionEventLine(
      json({ type: 'progress', sessionId: SESSION_IDS.a, phase: 'x', at: 'y' }),
    );

    expect(progress).toMatchObject({ ok: true, value: { type: 'progress' } });
    expect(parseSessionEventLine(json({ type: 'future_kind' }))).toEqual({
      ok: true,
      value: undefined,
    });
  });

  it('§2.4: refuses a status line without a session', () => {
    expect(parseSessionEventLine(json({ type: 'status' })).ok).toBe(false);
  });
});
