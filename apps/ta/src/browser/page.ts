import * as z from 'zod';
import { BrowserError, type Cdp } from './cdp-client';
import { PAGE_STATE_SCRIPT } from './page-scripts';

// The tab `ta browser` works on is the one the owner sees: the visible page target.

export interface Page {
  readonly cdp: Cdp;
  readonly sessionId: string;
  evaluate(expression: string): Promise<unknown>;
}

const Targets = z.object({
  targetInfos: z.array(
    z.looseObject({ targetId: z.string(), type: z.string(), url: z.string(), title: z.string() }),
  ),
});
const Attached = z.object({ sessionId: z.string() });
const Evaluated = z.object({
  result: z.looseObject({ value: z.unknown().optional() }),
  exceptionDetails: z.unknown().optional(),
});
export const PageState = z.object({
  url: z.string(),
  title: z.string(),
  ready: z.string(),
  visible: z.boolean(),
  width: z.number(),
  height: z.number(),
});
export type PageState = z.infer<typeof PageState>;

export async function pageTargets(cdp: Cdp) {
  const { targetInfos } = Targets.parse(await cdp.call('Target.getTargets'));
  return targetInfos.filter((target) => target.type === 'page');
}

async function attach(cdp: Cdp, targetId: string): Promise<Page> {
  const { sessionId } = Attached.parse(
    await cdp.call('Target.attachToTarget', { targetId, flatten: true }),
  );
  return {
    cdp,
    sessionId,
    async evaluate(expression) {
      const answer = Evaluated.parse(
        await cdp.call(
          'Runtime.evaluate',
          { expression, returnByValue: true, awaitPromise: true },
          sessionId,
        ),
      );
      if (answer.exceptionDetails !== undefined) throw new BrowserError('browser.script-failed');
      return answer.result.value;
    },
  };
}

const detach = (page: Page) =>
  page.cdp.call('Target.detachFromTarget', { sessionId: page.sessionId }).catch(() => undefined);

function noVisiblePage() {
  return new BrowserError(
    'browser.no-visible-page',
    'Use browser_tabs to explicitly activate a page on the shared desktop.',
  );
}

async function visiblePage(cdp: Cdp, ids: readonly string[]): Promise<Page> {
  for (const id of ids) {
    const page = await attach(cdp, id);
    try {
      const state = PageState.safeParse(await page.evaluate(PAGE_STATE_SCRIPT));
      if (state.data?.visible) return page;
    } catch (error) {
      await detach(page);
      throw error;
    }
    await detach(page);
  }
  throw noVisiblePage();
}

async function focus(page: Page) {
  await page.cdp.call('Page.bringToFront', {}, page.sessionId);
  if (!(await pageState(page)).visible) throw noVisiblePage();
}

export async function activatePage(cdp: Cdp, targetId: string) {
  await cdp.call('Target.activateTarget', { targetId });
  const page = await attach(cdp, targetId);
  try {
    await focus(page);
  } finally {
    await detach(page);
  }
}

/** Runs `action` on the visible tab, opening one when the browser has none. */
export async function withPage<T>(cdp: Cdp, action: (page: Page) => Promise<T>): Promise<T> {
  const ids = (await pageTargets(cdp)).map((target) => target.targetId);
  if (ids.length === 0) {
    const created = z
      .object({ targetId: z.string() })
      .parse(await cdp.call('Target.createTarget', { url: 'about:blank' }));
    ids.push(created.targetId);
  }
  const page = await visiblePage(cdp, ids);
  try {
    await focus(page);
    return await action(page);
  } finally {
    await detach(page);
  }
}

export async function pageState(page: Page): Promise<PageState> {
  return PageState.parse(await page.evaluate(PAGE_STATE_SCRIPT));
}
