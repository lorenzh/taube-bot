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
