import { describe, expect, it } from 'bun:test';
import { BrowserError, type Cdp } from './cdp-client';
import { browserTools, runBrowserTool, type BrowserDeps } from './tools';

const STATE = {
  url: 'https://example.test/',
  title: 'Example',
  ready: 'complete',
  visible: true,
  width: 1280,
  height: 800,
};

function fakeCdp(answers: Record<string, unknown> = {}) {
  const calls: { method: string; params: object; sessionId?: string | undefined }[] = [];
  const cdp: Cdp = {
    async call(method, params = {}, sessionId) {
      calls.push({ method, params, sessionId });
      if (method in answers) return answers[method];
      if (method === 'Target.getTargets') {
        return {
          targetInfos: [{ targetId: 'T1', type: 'page', url: STATE.url, title: STATE.title }],
        };
      }
      if (method === 'Target.attachToTarget') return { sessionId: 'S1' };
      if (method === 'Runtime.evaluate') {
        const expression = (params as { expression: string }).expression;
        if (expression.includes('scrollIntoView')) return { result: { value: { x: 100, y: 50 } } };
        return { result: { value: expression.includes('elements') ? { elements: [] } : STATE } };
      }
      if (method === 'Page.navigate') return { frameId: 'F1' };
      if (method === 'Page.captureScreenshot') return { data: 'c3ludGhldGlj' };
      return {};
    },
    close: () => undefined,
  };
  return { cdp, calls };
}

function deps(cdp: Cdp, running = true): BrowserDeps & { opened: number } {
  const value = {
    opened: 0,
    open: async () => (value.opened++, cdp),
    running: async () => running,
  };
  return value;
}

describe('browserTools', () => {
  it('offers only browser_ tools with strict input schemas', () => {
    const names = browserTools.map((tool) => tool.name);
    expect(names).toEqual([
      'browser_status',
      'browser_tabs',
      'browser_navigate',
      'browser_back',
      'browser_snapshot',
      'browser_click',
      'browser_type',
      'browser_press_key',
      'browser_scroll',
      'browser_screenshot',
    ]);
    for (const tool of browserTools)
      expect(tool.inputSchema).toMatchObject({ additionalProperties: false });
  });
});

describe('runBrowserTool', () => {
  it('reports a stopped desktop without starting it', async () => {
    const { cdp } = fakeCdp();
    const tools = deps(cdp, false);
    expect(await runBrowserTool('status', {}, tools)).toEqual({
      running: false,
      control: false,
      viewers: 0,
    });
    expect(tools.opened).toBe(0);
  });

  it('navigates the visible tab and waits for the load', async () => {
    const { cdp, calls } = fakeCdp();
    expect(await runBrowserTool('navigate', { url: 'https://example.test/' }, deps(cdp))).toEqual({
      url: STATE.url,
      title: STATE.title,
      loaded: true,
    });
    expect(calls.map((call) => call.method)).toContain('Page.bringToFront');
    expect(calls.find((call) => call.method === 'Page.navigate')).toMatchObject({
      sessionId: 'S1',
    });
    expect(calls.at(-1)?.method).toBe('Target.detachFromTarget');
  });

  it.each(['file:///etc/passwd', 'javascript:alert(1)', 'chrome://settings', 'not a url'])(
    'refuses to navigate to %s',
    async (url) => {
      const { cdp } = fakeCdp();
      expect(await runBrowserTool('navigate', { url }, deps(cdp))).toBeUndefined();
    },
  );

  it('clicks with real mouse events at the centre of the element', async () => {
    const { cdp, calls } = fakeCdp();
    await runBrowserTool('click', { ref: 3 }, deps(cdp));
    const mouse = calls.filter((call) => call.method === 'Input.dispatchMouseEvent');
    expect(mouse.map((call) => (call.params as { type: string }).type)).toEqual([
      'mouseMoved',
      'mousePressed',
      'mouseReleased',
    ]);
    expect(mouse[1]?.params).toMatchObject({ x: 100, y: 50, button: 'left' });
  });

  it('types by inserting text and presses Enter only when asked', async () => {
    const { cdp, calls } = fakeCdp();
    await runBrowserTool('type', { ref: 1, text: 'synthetic query', submit: true }, deps(cdp));
    expect(calls.find((call) => call.method === 'Input.insertText')?.params).toEqual({
      text: 'synthetic query',
    });
    expect(calls.filter((call) => call.method === 'Input.dispatchKeyEvent')).toHaveLength(2);
  });

  it('returns a screenshot as an image', async () => {
    const { cdp } = fakeCdp();
    expect(await runBrowserTool('screenshot', {}, deps(cdp))).toMatchObject({
      image: { data: 'c3ludGhldGlj', mimeType: 'image/jpeg' },
    });
  });

  it('tells the agent to wait while the owner controls the desktop', async () => {
    const tools: BrowserDeps = {
      open: () => Promise.reject(new BrowserError('desktop.manual-control')),
      running: async () => true,
    };
    expect(await runBrowserTool('snapshot', {}, tools)).toMatchObject({
      error: 'desktop.manual-control',
    });
    expect(await runBrowserTool('status', {}, tools)).toEqual({
      running: true,
      control: true,
      viewers: null,
    });
  });

  it('rejects unknown fields and keys', async () => {
    const { cdp } = fakeCdp();
    expect(await runBrowserTool('press_key', { key: 'F13' }, deps(cdp))).toBeUndefined();
    expect(await runBrowserTool('snapshot', { extra: 1 }, deps(cdp))).toBeUndefined();
  });

  it('closes the CDP connection after every call, so the desktop can go idle', async () => {
    const { cdp } = fakeCdp();
    let closed = 0;
    const counted = { ...cdp, close: () => void closed++ };
    await runBrowserTool('snapshot', {}, deps(counted));
    await runBrowserTool('click', { ref: 1 }, deps(counted));
    expect(closed).toBe(2);
  });
});

it('never selects a hidden tab as a fallback or types when visibility is unknown', async () => {
  for (const value of [{ ...STATE, visible: false }, null]) {
    const { cdp, calls } = fakeCdp({ 'Runtime.evaluate': { result: { value } } });
    expect(await runBrowserTool('type', { ref: 1, text: 'sample' }, deps(cdp))).toMatchObject({
      error: 'browser.no-visible-page',
    });
    expect(calls.map((c) => c.method)).not.toContain('Page.bringToFront');
    expect(calls.map((c) => c.method)).not.toContain('Input.insertText');
    expect(calls.at(-1)?.method).toBe('Target.detachFromTarget');
  }
});

it('stops if visibility changes after bringing a tab forward', async () => {
  const { cdp, calls } = fakeCdp();
  const call = cdp.call;
  cdp.call = async (method, params, id) => {
    if (method === 'Runtime.evaluate' && calls.some((c) => c.method === 'Page.bringToFront'))
      return { result: { value: { ...STATE, visible: false } } };
    return call(method, params, id);
  };
  expect(await runBrowserTool('screenshot', {}, deps(cdp))).toMatchObject({
    error: 'browser.no-visible-page',
  });
  expect(calls.map((c) => c.method)).not.toContain('Page.captureScreenshot');
});

it('only activates a listed page explicitly and checks the requested tab came forward', async () => {
  const { cdp, calls } = fakeCdp();
  expect(await runBrowserTool('tabs', { activate: 'unknown' }, deps(cdp))).toMatchObject({
    error: 'browser.no-page',
  });
  expect(calls.map((c) => c.method)).not.toContain('Target.activateTarget');
  expect(await runBrowserTool('tabs', { activate: 'T1' }, deps(cdp))).toMatchObject({
    tabs: [{ id: 'T1' }],
  });
  expect(calls.map((c) => c.method)).toContain('Page.bringToFront');
  expect(calls.at(-1)?.method).toBe('Target.detachFromTarget');
});
