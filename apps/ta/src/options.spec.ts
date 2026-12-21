import { describe, expect, it } from 'bun:test';
import { parseArguments, type ArgumentSpec } from './options';

const SPEC: ArgumentSpec = {
  positionals: ['NAME'],
  options: [
    { name: 'type', value: 'TYPE', description: 'A type.' },
    { name: 'program', value: 'NAME', repeatable: true, description: 'A program.' },
    { name: 'clear-host', description: 'A switch.' },
  ],
};

const parse = (...args: string[]) => parseArguments(args, SPEC);

describe('parseArguments', () => {
  it('§4.1: takes positionals and options in any order, with a space or an equals sign', () => {
    const parsed = parse('--type', 'cli-token', 'github', '--program=gh', '--program', 'git');

    expect(parsed).toMatchObject({ ok: true });
    expect(parsed.ok && parsed.value.positionals).toEqual(['github']);
    expect(parsed.ok && [...parsed.value.options]).toEqual([
      ['type', ['cli-token']],
      ['program', ['gh', 'git']],
    ]);
  });

  it('§4.1: a value may start with dashes and hold an equals sign after `--`', () => {
    const parsed = parseArguments(['--', '--not-an-option'], {
      options: [],
      positionals: ['TEXT'],
    });
    const pair = parse('github', '--program=a=b');

    expect(parsed.ok && parsed.value.positionals).toEqual(['--not-an-option']);
    expect(pair.ok && pair.value.options.get('program')).toEqual(['a=b']);
  });

  it('§4.1: refuses an unknown option, a repeated single one and a missing argument', () => {
    const failures = [
      parse('github', '--unknown'),
      parse('github', '--type', 'a', '--type', 'b'),
      parse('github', '--type'),
      parse('github', '--clear-host=yes'),
    ];

    for (const failure of failures) {
      expect(failure).toMatchObject({ ok: false, failure: { code: 'agent-api.usage' } });
    }
  });

  it('§4.1: refuses too few and too many positionals', () => {
    expect(parse()).toMatchObject({ ok: false });
    expect(parse('a', 'b')).toMatchObject({ ok: false });
  });
});
