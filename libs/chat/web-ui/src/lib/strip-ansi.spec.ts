import { stripAnsi } from './strip-ansi';

const ESC = String.fromCharCode(0x1b);
const BEL = String.fromCharCode(0x07);

describe('stripAnsi', () => {
  it('§2.2: removes colour and cursor sequences from a line of setup output', () => {
    const line = `${ESC}[1;31mnpm ERR!${ESC}[0m synthetic ${ESC}[2K${ESC}[10Dfailure`;

    expect(stripAnsi(line)).toBe('npm ERR! synthetic failure');
  });

  it('§2.2: removes operating system commands that end with BEL or with ESC and a backslash', () => {
    expect(stripAnsi(`${ESC}]0;title${BEL}text`)).toBe('text');
    expect(stripAnsi(`${ESC}]8;;https://example.test${ESC}\\link${ESC}]8;;${ESC}\\`)).toBe('link');
  });

  it('§2.2: removes other control characters and keeps tabs and line breaks', () => {
    expect(stripAnsi(`a\tb\nc\rd${BEL}e${ESC}7f`)).toBe('a\tb\ncdef');
  });

  it('§2.2: survives a sequence that is cut off at the end of the line', () => {
    expect(stripAnsi(`text${ESC}[31`)).toBe('text');
    expect(stripAnsi(`text${ESC}`)).toBe('text');
    expect(stripAnsi(`text${ESC}]0;never ends`)).toBe('text');
  });
});
