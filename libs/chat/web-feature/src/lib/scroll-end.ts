import { DOCUMENT } from '@angular/common';
import { inject } from '@angular/core';

/** How far from the end of the page still counts as "reading the newest message", in pixels. */
const NEAR_END_PX = 300;

/**
 * Scrolls the page to the end of the chat. With `onlyNearEnd` it does so only for a reader who
 * is already near the end, so a streaming answer does not pull someone away from older
 * messages. Call it in an injection context; the returned function runs after a render.
 */
export function injectScrollToEnd() {
  const doc = inject(DOCUMENT);
  return (end: HTMLElement | undefined, onlyNearEnd: boolean): void => {
    const win = doc.defaultView;
    if (end === undefined || win === null || typeof end.scrollIntoView !== 'function') return;
    const distance = doc.documentElement.scrollHeight - (win.scrollY + win.innerHeight);
    if (!onlyNearEnd || distance < NEAR_END_PX) end.scrollIntoView({ block: 'end' });
  };
}
