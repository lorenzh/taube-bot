import { type Locator, type Page } from '@playwright/test';
import {
  conversation,
  createAgent,
  seedChat,
  type CreatedAgent,
  type SeedMessage,
} from './support/chat-data';
import { expect, test } from './support/signed-in';

// Smallest touch target on a phone.
const MIN_TARGET = 44;
const PAGE_SIZE = 50;
const HISTORY_SIZE = 60;
const STARTED = new Date('2026-02-10T09:00:00.000Z');

async function expectTouchTarget(locator: Locator) {
  const box = await locator.boundingBox();
  expect(Math.round(box?.width ?? 0)).toBeGreaterThanOrEqual(MIN_TARGET);
  expect(Math.round(box?.height ?? 0)).toBeGreaterThanOrEqual(MIN_TARGET);
}

/** A new agent the page can open: the list is loaded first, so the session cookie is valid. */
async function newAgent(page: Page, label: string): Promise<CreatedAgent> {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: 'Agents' })).toBeVisible();
  return createAgent(page, label);
}

async function openChat(page: Page, agent: CreatedAgent) {
  await page.goto(`/agents/${agent.id}`);
  await expect(page.getByTestId('chat-title')).toHaveText(agent.name);
}

const ask = (text: string, requestId: string): SeedMessage[] => [
  { role: 'user', text, createdAt: STARTED.toISOString(), requestId },
];

test('§11.1: the list shows Taube first, then a new agent with backend and status, and tells that no container starts', async ({
  page,
}) => {
  const agent = await newAgent(page, 'Listed');
  await page.goto('/');

  const rows = page.getByTestId('agent-row');
  await expect(rows.first().getByTestId('agent-name')).toHaveText('Taube');
  const row = rows.filter({ hasText: agent.name });
  await expect(row.getByTestId('agent-meta')).toContainText('Claude');
  await expect(row.getByTestId('container-status')).toHaveAttribute('data-state', 'stopped');
  await expect(page.getByTestId('containers-unavailable')).toBeVisible();
  await expectTouchTarget(row.getByTestId('agent-link'));
});

test('§11.1: a row of the list opens the chat of that agent and the back link returns', async ({
  page,
}) => {
  const agent = await newAgent(page, 'Opened');
  await page.goto('/');
  await page
    .getByTestId('agent-row')
    .filter({ hasText: agent.name })
    .getByTestId('agent-link')
    .click();

  await expect(page).toHaveURL(new RegExp(`/agents/${agent.id}$`));
  await expect(page.getByTestId('chat-title')).toHaveText(agent.name);
  await expect(page.getByTestId('empty-chat')).toBeVisible();
  await expectTouchTarget(page.getByTestId('back'));

  await page.getByTestId('back').click();
  await expect(page.getByRole('heading', { level: 2, name: 'Agents' })).toBeVisible();
});

test('§11.1: a message to an agent whose container does not run waits in the queue and can be discarded', async ({
  page,
}) => {
  const agent = await newAgent(page, 'Waiting');
  await openChat(page, agent);

  await page.getByTestId('message-input').fill('Erster Auftrag');
  await expectTouchTarget(page.getByTestId('send'));
  await page.getByTestId('send').click();

  const waiting = page.getByTestId('waiting');
  await expect(waiting).toContainText('Erster Auftrag');
  await expect(waiting.getByTestId('waiting-state')).toHaveText('wartet');
  await expect(page.getByTestId('message-input')).toHaveValue('');

  await waiting.getByTestId('discard').click();
  await expect(page.getByTestId('waiting')).toHaveCount(0);
});

test('§11.1: the history loads in pages of 50 and "Ältere Nachrichten laden" adds the rest', async ({
  page,
}) => {
  const agent = await newAgent(page, 'Paged');
  seedChat(agent.id, [
    {
      startedAt: STARTED.toISOString(),
      closed: false,
      messages: conversation(HISTORY_SIZE, STARTED),
    },
  ]);
  await openChat(page, agent);

  await expect(page.getByTestId('message')).toHaveCount(PAGE_SIZE);
  await expect(page.getByTestId('message-text').last()).toHaveText(`Message ${HISTORY_SIZE}`);
  await expect(page.getByTestId('message-text').first()).toHaveText('Message 11');

  await expectTouchTarget(page.getByTestId('load-older'));
  await page.getByTestId('load-older').click();
  await expect(page.getByTestId('message')).toHaveCount(HISTORY_SIZE);
  await expect(page.getByTestId('message-text').first()).toHaveText('Message 1');
  await expect(page.getByTestId('load-older')).toHaveCount(0);
});

test('§11.1: a divider marks where a new session starts', async ({ page }) => {
  const agent = await newAgent(page, 'Sessions');
  const later = new Date(STARTED.getTime() + 3_600_000);
  seedChat(agent.id, [
    {
      startedAt: STARTED.toISOString(),
      closed: true,
      messages: conversation(2, STARTED, 'Old'),
    },
    { startedAt: later.toISOString(), closed: false, messages: conversation(2, later, 'Fresh') },
  ]);
  await openChat(page, agent);

  await expect(page.getByTestId('message')).toHaveCount(4);
  await expect(page.getByTestId('session-divider')).toHaveCount(1);
});

test('§11.1: after a pause the choice is "Fortsetzen" first and "Neu beginnen" sends a new session', async ({
  page,
}) => {
  const agent = await newAgent(page, 'Paused');
  seedChat(agent.id, [
    { startedAt: STARTED.toISOString(), closed: false, messages: conversation(2, STARTED) },
  ]);
  await openChat(page, agent);

  await expect(page.getByTestId('pause-choice')).toBeVisible();
  await expect(page.getByTestId('mode-continue')).toBeChecked();
  // The whole option is the touch target, not the small radio button.
  await expectTouchTarget(page.locator('label').filter({ has: page.getByTestId('mode-new') }));
  await page.getByTestId('mode-new').check();

  const request = page.waitForRequest(
    (candidate) =>
      candidate.method() === 'POST' && candidate.url().endsWith(`/api/chat/${agent.id}/messages`),
  );
  await page.getByTestId('message-input').fill('Etwas ganz anderes');
  await page.getByTestId('send').click();
  expect((await request).postDataJSON()).toEqual({ content: 'Etwas ganz anderes', mode: 'new' });
});

test('§11.1: a failed answer shows its error and "Erneut versuchen" sends the prompt again', async ({
  page,
}) => {
  const agent = await newAgent(page, 'Failing');
  const prompt = 'Fasse den Bericht zusammen';
  seedChat(agent.id, [
    {
      startedAt: STARTED.toISOString(),
      closed: false,
      messages: [
        ...ask(prompt, 'failing-1'),
        {
          role: 'agent',
          text: '',
          createdAt: new Date(STARTED.getTime() + 60_000).toISOString(),
          requestId: 'failing-1',
          status: 'failed',
          errorCode: 'chat.turn-failed',
        },
      ],
    },
  ]);
  await openChat(page, agent);

  await expect(page.getByTestId('turn-error')).toContainText(
    'Diese Antwort brach wegen eines Fehlers auf dem Server ab.',
  );
  await expectTouchTarget(page.getByTestId('retry-turn'));

  const request = page.waitForRequest(
    (candidate) =>
      candidate.method() === 'POST' && candidate.url().endsWith(`/api/chat/${agent.id}/messages`),
  );
  await page.getByTestId('retry-turn').click();
  expect((await request).postDataJSON()).toMatchObject({ content: prompt });
  await expect(page.getByTestId('waiting')).toContainText(prompt);
});

test('§11.1: offline the composer is locked and sending works again once the connection is back', async ({
  page,
}) => {
  const agent = await newAgent(page, 'Offline');
  await openChat(page, agent);

  await page.context().setOffline(true);
  await expect(page.getByTestId('composer-blocked')).toContainText('offline');
  await expect(page.getByTestId('message-input')).toBeDisabled();

  await page.context().setOffline(false);
  await expect(page.getByTestId('composer-blocked')).toHaveCount(0);
  await expect(page.getByTestId('message-input')).toBeEnabled();
});

// A real turn needs the launcher and a Taube in a container, which the e2e server does not
// have. This test plays the server's side of one turn instead: it answers the chat state with
// a running request and sends the socket's events itself. It proves what the page does with
// them; it does not prove that the server produces them.
test.describe('intercepted requests', () => {
  // This scenario replaces responses before the app loads. Keep Playwright in control of those requests.
  test.use({ serviceWorkers: 'block' });
  test('§11.1: a streamed answer grows while the turn runs, "Stopp" calls the stop route and the saved message replaces the stream', async ({
    page,
  }) => {
    const agent = await newAgent(page, 'Streaming');
    const requestId = `${agent.id}-live`;
    const turn = { running: true };

    await page.route(`**/api/chat/${agent.id}`, async (route) => {
      const response = await route.fetch();
      const state = (await response.json()) as Record<string, unknown>;
      await route.fulfill({
        response,
        json: { ...state, runningRequestId: turn.running ? requestId : null },
      });
    });
    const stops: string[] = [];
    await page.route(`**/api/chat/${agent.id}/stop`, async (route) => {
      stops.push(route.request().method());
      turn.running = false;
      await route.fulfill({ status: 204 });
    });
    let socket: { send: (frame: string) => void } | undefined;
    await page.routeWebSocket(/\/ws(\?|$)/, (ws) => {
      socket = ws;
      ws.send(JSON.stringify({ kind: 'hello', stream: crypto.randomUUID(), seq: 0 }));
    });
    const emit = (seq: number, type: string, payload: unknown) =>
      socket?.send(JSON.stringify({ kind: 'event', seq, type, payload }));

    await openChat(page, agent);
    await expect(page.getByTestId('stop')).toBeVisible();
    await expectTouchTarget(page.getByTestId('stop'));
    await expect.poll(() => socket !== undefined).toBe(true);

    emit(1, 'chat.delta', { agentId: agent.id, requestId, append: 'Ich fange ', reset: false });
    emit(2, 'chat.delta', { agentId: agent.id, requestId, append: 'gerade an.', reset: false });
    await expect(page.getByTestId('streamed-answer')).toHaveText('Ich fange gerade an.');

    await page.getByTestId('stop').click();
    await expect.poll(() => stops).toEqual(['POST']);

    emit(3, 'chat.message', {
      message: {
        id: 9001,
        agentId: agent.id,
        chatSessionId: 1,
        role: 'agent',
        kind: 'message',
        requestId,
        text: 'Ich fange gerade an.',
        status: 'aborted',
        abortReason: 'user',
        errorCode: null,
        tools: [],
        omittedTools: 0,
        taubeSessionId: null,
        turnNumber: null,
        createdAt: new Date().toISOString(),
      },
      textOmitted: false,
      toolsOmitted: false,
    });
    emit(4, 'chat.turn', { agentId: agent.id, requestId, chatSessionId: 1, state: 'ended' });

    await expect(page.getByTestId('streamed-answer')).toHaveCount(0);
    await expect(page.getByTestId('message-text')).toHaveText('Ich fange gerade an.');
    await expect(page.getByTestId('aborted')).toHaveText('abgebrochen');
    await expect(page.getByTestId('stop')).toHaveCount(0);
  });
});

test('§7: replying to a routine quotes its stored result in the chat', async ({ page }) => {
  const agent = await newAgent(page, 'Morning');
  const now = new Date().toISOString();
  seedChat(agent.id, [
    {
      startedAt: now,
      closed: true,
      messages: [{ role: 'agent', kind: 'routine', createdAt: now, text: 'Daily report' }],
    },
  ]);
  await openChat(page, agent);
  await page.getByRole('button', { name: 'Antworten', exact: true }).click();
  await expect(page.getByRole('blockquote')).toHaveText('Daily report');
  await page.getByTestId('message-input').fill('Details');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('waiting')).toContainText('> Daily report');
  await expect(page.getByTestId('waiting')).toContainText('Details');
});
