import { OUTPUT_LINE_MAX_CHARS } from './control.constants';

export interface OutputTail {
  push(data: string): void;
  /** The last lines, the unfinished last line included. */
  lines(): string[];
}

const cut = (line: string) => line.slice(0, OUTPUT_LINE_MAX_CHARS);

/** Keeps the last `maxLines` lines of an output stream that arrives in chunks. */
export function createOutputTail(maxLines: number): OutputTail {
  let lines: string[] = [];
  let partial = '';
  return {
    push(data) {
      const parts = (partial + data).split('\n');
      partial = cut(parts.pop() ?? '');
      lines = [...lines, ...parts.map(cut)].slice(-maxLines);
    },
    lines: () => (partial === '' ? [...lines] : [...lines, partial].slice(-maxLines)),
  };
}
