const slots = [1, 2, 3, 4];
export const nextTab = (tabs: readonly number[]) => slots.find((n) => !tabs.includes(n));

export function controlKey(key: string) {
  return /^[a-z]$/i.test(key) ? String.fromCharCode(key.toUpperCase().charCodeAt(0) - 64) : key;
}
export function sizeFrame(cols: number, rows: number) {
  const view = new DataView(new ArrayBuffer(4));
  view.setUint16(0, cols);
  view.setUint16(2, rows);
  return new Uint8Array(view.buffer);
}
export const shortcuts = [
  ['Esc', '\x1b'],
  ['Tab', '\t'],
  ['↑', '\x1b[A'],
  ['↓', '\x1b[B'],
  ['←', '\x1b[D'],
  ['→', '\x1b[C'],
  ['↵', '\r'],
] as const;
