import type { Page, WebSocketRoute } from '@playwright/test';
import { createAgent } from './support/chat-data';
import { expect, test } from './support/signed-in';

test.use({ serviceWorkers: 'block' });
test('Live workspace checks the passkey and navigates workspace files without leaving chat', async ({
  page,
}) => {
  const agent = await createAgent(page, 'Workspace');
  const base = '**/api/live/' + agent.id;
  await page.route(base + '/files?*', (route) =>
    route.fulfill({
      json: { entries: [{ name: 'readme.txt', kind: 'file', size: 5 }], truncated: false },
    }),
  );
  await page.route(base + '/download?*', (route) => route.fulfill({ body: 'Hello' }));
  await page.route(base + '/status', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), running: true, startId: 31 },
    });
  });
  await page.goto('/agents/' + agent.id);
  await page.getByTestId('live-open').click();
  await page.getByTestId('live-unlock').click();
  const files = page.getByTestId('live-files');
  await files.click();
  await page.getByText('readme.txt', { exact: true }).click();
  await expect(page.locator('ta-live-files pre')).toHaveText('Hello');
  await page.getByTestId('live-close').click();
  await expect(page.getByTestId('message-input')).toBeVisible();
});

test('Live workspace keeps shell sockets connected in background tabs', async ({ page }) => {
  const agent = await createAgent(page, 'Live clients');
  const base = '**/api/live/' + agent.id;
  await mockWorkspace(page, base);
  const shells: WebSocketRoute[] = [];
  const keys: string[] = [];

  await page.routeWebSocket(base + '/terminal?*', (socket) => {
    shells.push(socket);
    socket.onMessage((data) => {
      if (typeof data === 'string') keys.push(data);
    });
  });

  await page.goto('/agents/' + agent.id);
  await page.getByTestId('live-open').click();
  await expect(page.getByTestId('live-output')).toHaveText('<i>demo</i>');
  await page.getByTestId('live-terminal').click();
  await expect(page.locator('.xterm-screen')).toBeVisible();
  await expect(page.locator('ta-live-terminal [role=status]')).toContainText('Verbunden');
  await page.getByRole('button', { name: 'Tab', exact: true }).click();
  await expect.poll(() => keys).toContain('\t');
  await page.getByRole('button', { name: 'Neues Terminal' }).click();
  await expect.poll(() => shells.length).toBe(2);
  shells[0]?.send('background');
  await page.locator('ta-live-terminal').getByRole('button', { name: '1', exact: true }).click();
  await expect(page.locator('.xterm-rows:visible')).toContainText('background');
  expect(shells).toHaveLength(2);
  await page.getByTestId('live-files').click();
  await expect(page.locator('.xterm-screen')).toHaveCount(0);
});

test('Live workspace switches back to view-only and reports a refused desktop connection', async ({
  page,
}) => {
  const agent = await createAgent(page, 'Live desktop');
  await mockWorkspace(page, '**/api/live/' + agent.id);
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  const modes: string[] = [];
  page.on('websocket', (socket) => {
    const url = new URL(socket.url());
    if (url.pathname.endsWith('/desktop')) modes.push(url.searchParams.get('mode') ?? '');
  });
  await page.goto('/agents/' + agent.id);
  await page.getByTestId('live-open').click();
  await page.getByTestId('live-desktop').click();
  await expect.poll(() => modes).toEqual(['view']);
  await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
  await expect.poll(() => modes).toEqual(['view', 'control']);
  await page.getByRole('button', { name: 'Freigeben', exact: true }).click();
  await expect.poll(() => modes).toEqual(['view', 'control', 'view']);
  await expect(page.locator('ta-live-desktop [role=status]')).toHaveText('Getrennt');
  expect(errors).toHaveLength(0);
});

async function mockWorkspace(page: Page, base: string) {
  await page.route(base + '/status', (route) =>
    route.fulfill({ json: { running: true, authorized: true, startId: 31 } }),
  );
  await page.route(base + '/activity', (route) =>
    route.fulfill({ json: { requestId: null, tools: [] } }),
  );
  await page.route(base + '/activity?watch=1', (route) =>
    route.fulfill({ json: { requestId: null, tools: [], liveOutput: '<i>demo</i>' } }),
  );
  await page.route(base + '/settings', (route) =>
    route.fulfill({
      json: {
        desktop: true,
        terminal: true,
        takeover: true,
        browser: true,
        resolution: '1280x800',
        idleMinutes: 10,
      },
    }),
  );
}

test('Live workspace protects settings changes and file access with fresh verification', async ({
  page,
}) => {
  const agent = await createAgent(page, 'Verified workspace');
  await page.goto('/agents/' + agent.id);
  const check = () =>
    page.evaluate(async (id) => {
      const base = '/api/live/' + id;
      const settings = await fetch(base + '/settings');
      const current = await settings.json();
      const files = await fetch(base + '/files');
      const save = await fetch(base + '/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...current, terminal: false }),
      });
      return {
        browser: current.browser,
        files: files.status,
        cache: files.headers.get('cache-control'),
        save: save.status,
      };
    }, agent.id);
  expect(await check()).toMatchObject({ browser: false, files: 403, save: 403 });
  await page.getByTestId('live-open').click();
  await page.getByTestId('live-unlock').click();
  await expect(page.getByTestId('live-start')).toBeVisible();
  expect(await check()).toEqual({ browser: false, files: 200, cache: 'no-store', save: 200 });
});

test('Live workspace connects even when the phone never finishes a video decoder probe', async ({
  page,
}) => {
  const agent = await createAgent(page, 'Mobile desktop');
  await mockWorkspace(page, '**/api/live/' + agent.id);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'VideoDecoder', {
      configurable: true,
      value: { isConfigSupported: () => new Promise(() => undefined) },
    });
  });
  const modes: string[] = [];
  page.on('websocket', (socket) => {
    const url = new URL(socket.url());
    if (url.pathname.endsWith('/desktop')) modes.push(url.searchParams.get('mode') ?? '');
  });
  await page.goto('/agents/' + agent.id);
  await page.getByTestId('live-open').click();
  await page.getByTestId('live-desktop').click();
  await expect(page.getByRole('button', { name: 'Vollbild', exact: true })).toBeVisible();
  await expect.poll(() => modes).toEqual(['view']);
});

test('New agents allow desktop automation and remember an opt-out independently of Chrome', async ({
  page,
}) => {
  const agent = await createAgent(page, 'Graphical tools');
  const url = '/agents/' + agent.id + '/settings';
  await page.goto(url);
  const form = page.locator('ta-live-settings');
  const computer = form.getByRole('checkbox', { name: 'Computersteuerung durch den Agenten' });
  const browser = form.getByRole('checkbox', { name: /^Browser/ });
  const desktop = form.getByRole('checkbox', { name: 'Desktop', exact: true });
  await expect(computer).toBeChecked();
  await expect(browser).not.toBeChecked();
  await computer.uncheck();
  await browser.check();
  await expect(computer).not.toBeChecked();
  await form.getByRole('button', { name: 'Arbeitsbereich speichern' }).click();
  await expect(form.getByRole('status')).toHaveText('Gespeichert');
  await page.reload();
  await expect(browser).toBeChecked();
  await expect(computer).not.toBeChecked();
  await computer.check();
  await expect(browser).toBeChecked();
  await desktop.uncheck();
  await expect(computer).toBeDisabled();
  await expect(computer).not.toBeChecked();
  await desktop.check();
  await expect(computer).not.toBeChecked();
});

type StopResult = 'busy' | 'failed' | 'changed' | 'locked' | 'stopped';

async function openRunningContainer(page: Page, responses: StopResult[]) {
  const agent = await createAgent(page, 'Container controls');
  const base = '**/api/live/' + agent.id;
  await mockWorkspace(page, base);
  const calls: unknown[] = [];
  let startId: number | null = 31;
  let authorized = true;
  await page.route(base + '/status', (route) =>
    route.fulfill({ json: { running: startId !== null, authorized, startId } }),
  );
  await page.route(base + '/stop', (route) => {
    const request = route.request();
    expect(request.method()).toBe('POST');
    calls.push(request.postDataJSON());
    const error = responses.shift();
    if (error === 'stopped') {
      startId = null;
      return route.fulfill({ status: 204 });
    }
    if (error === 'changed') startId = 32;
    if (error === 'locked') authorized = false;
    const status = error === 'locked' ? 403 : error === 'failed' ? 503 : 409;
    return route.fulfill({ status, json: { error } });
  });
  await page.goto('/agents/' + agent.id);
  await page.getByTestId('live-open').click();
  await page.getByTestId('live-stop').click();
  return calls;
}

test('Stopping a running container needs explicit confirmation and returns to Start', async ({
  page,
}) => {
  const calls = await openRunningContainer(page, ['stopped']);
  await page.getByTestId('live-stop-cancel').click();
  await expect(page.getByTestId('live-stop-confirm')).toBeHidden();
  expect(calls).toEqual([]);
  await page.getByTestId('live-stop').click();
  await page.getByTestId('live-stop-confirm').click();
  await expect(page.getByTestId('live-start')).toBeVisible();
  await expect(page.getByTestId('live-stop')).toBeHidden();
  expect(calls).toEqual([{ startId: 31 }]);
  await page.getByTestId('live-close').click();
  await expect(page.getByTestId('message-input')).toBeVisible();
});

test('Stop reports a busy agent and a runtime failure without assuming success', async ({
  page,
}) => {
  const calls = await openRunningContainer(page, ['busy', 'failed']);
  for (const error of ['busy', 'failed']) {
    await page.getByTestId('live-stop-confirm').click();
    const alert = page.getByTestId('live-stop-error');
    await expect(alert).toHaveAttribute('data-error', error);
    await expect(alert).toBeVisible();
    await expect(page.getByTestId('live-start')).toBeHidden();
  }
  expect(calls).toEqual([{ startId: 31 }, { startId: 31 }]);
});

test('A replacement container needs a new confirmation and expired verification locks the workspace', async ({
  page,
}) => {
  const calls = await openRunningContainer(page, ['changed', 'locked']);
  await page.getByTestId('live-stop-confirm').click();
  await expect(page.getByTestId('live-stop-error')).toHaveAttribute('data-error', 'changed');
  await page.getByTestId('live-stop-cancel').click();
  expect(calls).toEqual([{ startId: 31 }]);
  await page.getByTestId('live-stop').click();
  await page.getByTestId('live-stop-confirm').click();
  await expect(page.getByTestId('live-unlock')).toBeVisible();
  await expect(page.getByTestId('live-stop')).toBeHidden();
  expect(calls).toEqual([{ startId: 31 }, { startId: 32 }]);
});
