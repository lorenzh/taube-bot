import type { SummaryText } from '@taube-bot/chat/contracts';
const reasons = new Map([
  ['age', 'memory.age'],
  ['budget', 'memory.overBudget'],
  ['unavailable', 'memory.noSummary'],
  ['superseded', 'memory.superseded'],
]);

export function exclusion(value: string) {
  const start = value.lastIndexOf(' · ');
  const key = reasons.get(value.slice(start + 3));
  if (start < 0 || !key) return { label: value, key: 'memory.unknown' };
  return { label: value.slice(0, start), key };
}
export function bytes(value: SummaryText | undefined) {
  if (!value) return 0;
  return new TextEncoder().encode(value.topic + value.short + value.full).length;
}

const notices = new Map([
  ['Context', 'memory.contextFrame'],
  ['Header', 'memory.header'],
  ['Tools', 'memory.toolNote'],
]);
const variants = new Map([
  ['pinned', { kind: 'memory', key: 'memory.pinned' }],
  ['match', { kind: 'memory', key: 'memory.matched' }],
  ['pending', { kind: 'fallback', key: 'memory.processing' }],
  ['topic', { kind: 'summary', key: 'memory.topic' }],
  ['full', { kind: 'summary', key: 'memory.full' }],
  ['short', { kind: 'summary', key: 'memory.short' }],
]);

/** Parse only server-generated labels. Block text is displayed verbatim. */
export function metadata(label: string, kind?: string) {
  const plain = { title: label, suffix: null };
  if (kind === 'global' && label === 'Global') return { title: '', suffix: null };
  const note = notices.get(label);
  if (kind === 'notice' && note) return { title: '', suffix: note };
  const split = label.lastIndexOf(' · ');
  if (split < 0) return plain;
  const variant = variants.get(label.slice(split + 3));
  if (!variant || (kind && variant.kind !== kind)) return plain;
  return { title: label.slice(0, split), suffix: variant.key };
}
export function summaryModel(value: string) {
  if (value === 'manual') return 'memory.manual';
  return value === 'extractive' ? 'memory.localExtract' : null;
}
export function effortLabel(value: string) {
  if (value === 'default') return 'memory.standard';
  return ['low', 'medium', 'high'].includes(value) ? 'memory.' + value : null;
}
