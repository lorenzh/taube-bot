import type { de } from './de';
export const en: Record<keyof typeof de, string> = {
  title: 'Search',
  placeholder: 'Search messages',
  action: 'Search',
  hint: 'Search chats, tool titles and sub-agent results, including archived chats.',
  archive: 'Archive',
  back: 'Back to results',
  open: 'Open current chat',
  nothing: 'No results. Try a different term.',
  failed: 'Search failed. Please try again.',
  next: 'More results',
  previous: 'Previous',
  busy: 'Loading…',
  match: 'Match',
  child: 'Sub-agent result',
  user: 'You',
};
