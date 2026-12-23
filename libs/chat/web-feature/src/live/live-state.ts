import type { Activity } from '@taube-bot/chat/web-data-access';

export const chatWidth = (percent: number) => Math.max(36, Math.min(64, Math.round(percent)));
type Summary = Pick<Activity, 'requestId' | 'tools'>;

export function summaryFor(
  previous: Summary | null,
  { phase, activity }: { phase?: string; activity?: Activity | null },
): Summary | null {
  if (phase === 'locked' || phase === 'failed') return null;
  if (!activity?.requestId || !activity.tools.length) return previous;
  return { requestId: activity.requestId, tools: activity.tools };
}

export function isBrowserTool(tool: { title: string; kind: string }) {
  return /(?:^|[^a-z])(browser|playwright|chrome|chromium|puppeteer)(?:[^a-z]|$)/i.test(
    tool.kind + ' ' + tool.title,
  );
}
