import { describe, expect, it } from 'bun:test';
import { createManualClock } from '../clock/manual-clock';
import { createLogger } from './logger';

function setup(level: 'debug' | 'info' | 'warn' | 'error' = 'info') {
  const lines: string[] = [];
  const clock = createManualClock(new Date('2026-03-01T10:00:00.000Z'));
  const logger = createLogger({ level, clock, write: (line) => lines.push(line) });
  return { lines, logger };
}

describe('createLogger', () => {
  it('§10.4: writes one JSON line with level, UTC time, message and fields', () => {
    const { lines, logger } = setup();

    logger.info('agent started', { agentId: 'a1', durationMs: 12 });

    expect(lines.map((line) => JSON.parse(line))).toEqual([
      {
        level: 'info',
        time: '2026-03-01T10:00:00.000Z',
        msg: 'agent started',
        agentId: 'a1',
        durationMs: 12,
      },
    ]);
  });

  it('§10.4: skips levels below the configured one', () => {
    const { lines, logger } = setup('warn');

    logger.debug('detail');
    logger.info('note');
    logger.warn('careful');
    logger.error('broken');

    expect(lines.map((line) => JSON.parse(line).level)).toEqual(['warn', 'error']);
  });

  it('§10.4: a field cannot overwrite level, time or message', () => {
    const { lines, logger } = setup();

    logger.info('real', { level: 'fake', time: 'fake', msg: 'fake' });

    expect(JSON.parse(lines[0] ?? '')).toMatchObject({ level: 'info', msg: 'real' });
  });

  it('§10.4: writes an Error field as name and message', () => {
    const { lines, logger } = setup();

    logger.error('request failed', { error: new RangeError('too big') });

    expect(JSON.parse(lines[0] ?? '').error).toEqual({ name: 'RangeError', message: 'too big' });
  });

  it('§10.4: writes a fallback line for a cyclic field instead of throwing', () => {
    const { lines, logger } = setup();
    const cyclic: Record<string, unknown> = {};
    cyclic['self'] = cyclic;

    logger.info('state changed', { cyclic });

    expect(lines.map((line) => JSON.parse(line))).toEqual([
      {
        level: 'info',
        time: '2026-03-01T10:00:00.000Z',
        msg: 'state changed',
        logError: 'fields could not be serialized',
      },
    ]);
  });

  it('§10.4: writes a fallback line for a BigInt field instead of throwing', () => {
    const { lines, logger } = setup();

    logger.warn('counter', { total: 10n });

    expect(JSON.parse(lines[0] ?? '').logError).toBe('fields could not be serialized');
  });
});
