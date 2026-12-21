import { describe, expect, it } from 'bun:test';
import { CANARY } from '../testing';
import { createOutputGate } from './output-gate';

const text = (frames: readonly { data: string }[]) => frames.map(({ data }) => data).join('');

describe('output to the agent (spec §5.3 step 5)', () => {
  it('§5.3: the cap cuts masked text, so a value at the cap is never passed on in part', () => {
    const gate = createOutputGate({ mode: 'masked', values: [CANARY], maxBytes: 20 });

    const passed = [...gate.accept('stdout', `${'a'.repeat(16)}${CANARY}tail`), ...gate.end()];

    expect(text(passed)).toBe(`${'a'.repeat(16)}***t`);
    expect(gate.truncated()).toBe(true);
  });

  it('§5.3: the cap counts UTF-8 bytes and never splits a character', () => {
    const gate = createOutputGate({ mode: 'masked', values: [CANARY], maxBytes: 5 });

    const passed = [...gate.accept('stderr', 'ääää'), ...gate.end()];

    expect(text(passed)).toBe('ää');
  });

  it('§5.3: stdout and stderr share the cap', () => {
    const gate = createOutputGate({ mode: 'masked', values: ['synthetic'], maxBytes: 40 });

    gate.accept('stdout', 'o'.repeat(30));
    gate.accept('stderr', 'e'.repeat(30));
    const passed = [...gate.end()];

    expect(text(passed).length).toBeLessThanOrEqual(40);
    expect(gate.truncated()).toBe(true);
  });

  it('E69: `exit-code-only` passes nothing', () => {
    const gate = createOutputGate({ mode: 'exit-code-only', values: [CANARY], maxBytes: 100 });

    expect([...gate.accept('stdout', 'deployed'), ...gate.end()]).toEqual([]);
    expect(gate.truncated()).toBe(false);
  });
});
