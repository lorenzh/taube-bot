import * as z from 'zod';
import { BrowserError } from './cdp-client';
import { pageState, type Page } from './page';
import { centreScript, selectScript, SNAPSHOT_SCRIPT } from './page-scripts';

// Real input events through CDP, so the owner watching the desktop sees every step.

const LOAD_TIMEOUT_MS = 15_000;
const POLL_MS = 250;
const SCREENSHOT_QUALITY = 70;
const SCROLL_FRACTION = 0.8;

export const KEYS = {
  Enter: { code: 'Enter', keyCode: 13, text: '\r' },
  Tab: { code: 'Tab', keyCode: 9 },
  Escape: { code: 'Escape', keyCode: 27 },
  Backspace: { code: 'Backspace', keyCode: 8 },
  Delete: { code: 'Delete', keyCode: 46 },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { code: 'ArrowDown', keyCode: 40 },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { code: 'ArrowRight', keyCode: 39 },
  PageUp: { code: 'PageUp', keyCode: 33 },
  PageDown: { code: 'PageDown', keyCode: 34 },
  Home: { code: 'Home', keyCode: 36 },
  End: { code: 'End', keyCode: 35 },
  Space: { code: 'Space', keyCode: 32, text: ' ' },
} as const;
export type Key = keyof typeof KEYS;

const Point = z.object({ x: z.number(), y: z.number() }).nullable();
const Navigated = z.object({ errorText: z.string().optional() });
const History = z.object({
  currentIndex: z.number(),
  entries: z.array(z.object({ id: z.number() })),
});
const Screenshot = z.object({ data: z.string() });

async function settled(page: Page) {
  const deadline = Date.now() + LOAD_TIMEOUT_MS;
  let state = await pageState(page);
  while (state.ready !== 'complete' && Date.now() < deadline) {
    await Bun.sleep(POLL_MS);
    state = await pageState(page);
  }
  return { url: state.url, title: state.title, loaded: state.ready === 'complete' };
}

export async function navigate(page: Page, url: string) {
  const answer = Navigated.parse(await page.cdp.call('Page.navigate', { url }, page.sessionId));
  if (answer.errorText) throw new BrowserError('browser.navigation-failed', answer.errorText);
  return settled(page);
}

export async function back(page: Page) {
  const history = History.parse(
    await page.cdp.call('Page.getNavigationHistory', {}, page.sessionId),
  );
  const entry = history.entries[history.currentIndex - 1];
  if (!entry) throw new BrowserError('browser.no-history');
  await page.cdp.call('Page.navigateToHistoryEntry', { entryId: entry.id }, page.sessionId);
  return settled(page);
}

export const snapshot = (page: Page) => page.evaluate(SNAPSHOT_SCRIPT);

async function mouse(page: Page, type: string, point: { x: number; y: number }, extra = {}) {
  await page.cdp.call('Input.dispatchMouseEvent', { type, ...point, ...extra }, page.sessionId);
}

export async function click(page: Page, ref: number) {
  const point = Point.parse(await page.evaluate(centreScript(ref)));
  if (!point) throw new BrowserError('browser.ref-not-found', 'Element gone; take a new snapshot.');
  await mouse(page, 'mouseMoved', point);
  await mouse(page, 'mousePressed', point, { button: 'left', clickCount: 1 });
  await mouse(page, 'mouseReleased', point, { button: 'left', clickCount: 1 });
  return settled(page);
}

export async function pressKey(page: Page, key: Key) {
  const definition = { key: key === 'Space' ? ' ' : key, ...KEYS[key] };
  const { keyCode, ...rest } = definition;
  const common = { ...rest, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode };
  await page.cdp.call('Input.dispatchKeyEvent', { type: 'keyDown', ...common }, page.sessionId);
  await page.cdp.call('Input.dispatchKeyEvent', { type: 'keyUp', ...common }, page.sessionId);
  return settled(page);
}

export async function type(page: Page, ref: number, text: string, submit: boolean) {
  await click(page, ref);
  await page.evaluate(selectScript(ref));
  await page.cdp.call('Input.insertText', { text }, page.sessionId);
  return submit ? pressKey(page, 'Enter') : settled(page);
}

export async function scroll(page: Page, direction: 'up' | 'down', pages: number) {
  const { width, height } = await pageState(page);
  const deltaY = (direction === 'down' ? 1 : -1) * pages * height * SCROLL_FRACTION;
  await mouse(page, 'mouseWheel', { x: width / 2, y: height / 2 }, { deltaX: 0, deltaY });
  return settled(page);
}

export async function screenshot(page: Page) {
  const shot = Screenshot.parse(
    await page.cdp.call(
      'Page.captureScreenshot',
      { format: 'jpeg', quality: SCREENSHOT_QUALITY },
      page.sessionId,
    ),
  );
  const { url, title } = await pageState(page);
  return { url, title, image: { data: shot.data, mimeType: 'image/jpeg' } };
}
