export const splitNames = (value: string) => value.split(/[\s,]+/).filter(Boolean);

export function formatFields(fields: Record<string, string>) {
  return Object.entries(fields)
    .map(([key, value]) => {
      const encoded = value
        .replaceAll('\\', '\\\\')
        .replaceAll('\n', '\\n')
        .replaceAll('\r', '\\r');
      return key + '=' + encoded;
    })
    .join('\n');
}

function decodeField(value: string) {
  return value.replace(/\\[\\nr]/g, (escape) => {
    if (escape === '\\n') return '\n';
    return escape === '\\r' ? '\r' : '\\';
  });
}

export function openFields(value: string): Record<string, string> | null {
  const fields = new Map<string, string>();
  for (const line of value.split('\n')) {
    if (!line) continue;
    const separator = line.indexOf('=');
    const key = line.slice(0, separator).trim();
    if (separator < 1 || fields.has(key)) return null;
    fields.set(key, decodeField(line.slice(separator + 1)));
  }
  return Object.fromEntries(fields);
}

/** Password controls are the only draft. Clear them before starting any request. */
export function takeValues(form: HTMLFormElement): Record<string, string> {
  const entries = Array.from(new FormData(form).entries()).filter(([, value]) => value !== '');
  HTMLFormElement.prototype.reset.call(form);
  return Object.fromEntries(entries.map(([key, value]) => [key, String(value)]));
}
export function auditParams(params: Record<string, string>) {
  return Object.fromEntries(Object.entries(params).filter(([, value]) => value !== ''));
}
