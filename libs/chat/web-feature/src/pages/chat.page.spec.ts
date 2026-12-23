import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideSpartanHlm } from '@taube-bot/shared/helm/utils/overlay';
import { err, ok } from '@taube-bot/shared/contracts';
import { byTestId, chatState, fakeServer, message, pageProviders, STOPPED } from '../testing';
import ChatPage from './chat.page';

type Server = ReturnType<typeof fakeServer>;

async function render(configure: (server: Server) => void = () => undefined, id = 'writer') {
  const server = fakeServer();
  configure(server);
  const { providers, push, resync } = pageProviders(server);
  TestBed.configureTestingModule({ providers: [...providers, provideSpartanHlm()] });
  const fixture = TestBed.createComponent(ChatPage);
  fixture.componentRef.setInput('id', id);
  const root = fixture.nativeElement as HTMLElement;
  const settled = async () => {
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(byTestId(root, 'chat-failure').length + byTestId(root, 'message-input').length).toBe(
        1,
      );
    });
  };
  await settled();
  const type = async (text: string) => {
    const input = byTestId(root, 'message-input')[0] as HTMLTextAreaElement;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  return { fixture, root, server, push, resync, type };
}

const texts = (root: HTMLElement) =>
  byTestId(root, 'message-text').map((item) => item.textContent?.trim());

describe('ChatPage', () => {
  it('opens the history, marks the active conversation and waits for delete confirmation', async () => {
    const { fixture, root, server } = await render((state) => {
      state.answers['sessions'] = ok({
        sessions: [
          {
            chatSessionId: 1,
            title: 'Example',
            messageCount: 2,
            canResume: true,
            updatedAt: message(1).createdAt,
          },
        ],
        nextOffset: null,
      });
    });
    byTestId(root, 'session-history')[0]?.click();
    await fixture.whenStable();
    const row = byTestId(document.body, 'session-row')[0];
    expect(row?.textContent).toContain('Example');
    expect(row?.getAttribute('aria-current')).toBe('true');
    const click = async (label: string) => {
      const button = await vi.waitFor(() => {
        const match = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
          (item) => item.textContent?.trim() === label || item.getAttribute('aria-label') === label,
        );
        if (!match) throw new Error(`Missing button: ${label}`);
        return match;
      });
      button.click();
      await fixture.whenStable();
    };
    await click('Session-Optionen');
    await click('Löschen');
    expect(server.calls).not.toContain('deleteSession writer 1');
    await click('Session löschen');
    expect(server.calls).toContain('deleteSession writer 1');
    expect(byTestId(document.body, 'session-row')).toHaveLength(0);
  });
  it('§6: highlights the turn opened from the audit', async () => {
    const { fixture, root } = await render((server) => {
      server.history = [message(1), message(2)];
    });
    fixture.componentRef.setInput('request', 'req-1');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(root.querySelector('[data-audit-target]')?.textContent).toContain('Synthetic text 1');
    });
  });
  it('§11.1: opens the chat of the agent with its history', async () => {
    const { root } = await render((server) => {
      server.history = [message(1, { role: 'user' }), message(2)];
    });

    expect(byTestId(root, 'chat-title')[0]?.textContent?.trim()).toBe('Writer');
    expect(texts(root)).toEqual(['Synthetic text 1', 'Synthetic text 2']);
  });

  it('§9.4: sends a message, empties the field and keeps it waiting until its turn starts', async () => {
    const { fixture, root, server, type } = await render();

    await type('Synthetic question');
    server.state = chatState({
      runningRequestId: 'req-0',
      waiting: [
        {
          requestId: 'req-new',
          kind: 'message',
          content: 'Synthetic question',
          createdAt: '2026-03-01T10:00:00.000Z',
        },
      ],
      waitingTotal: 1,
    });
    byTestId(root, 'send')[0]?.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(byTestId(root, 'waiting')).toHaveLength(1);
    });

    expect(server.calls).toContain('send writer continue Synthetic question');
    expect((byTestId(root, 'message-input')[0] as HTMLTextAreaElement).value).toBe('');
  });

  it('§10.4: keeps the text and says why when the message was not taken', async () => {
    const { fixture, root, server, type } = await render((state) => {
      state.answers['send'] = err('chat.dispatch-failed');
    });

    await type('Synthetic question');
    byTestId(root, 'send')[0]?.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(byTestId(root, 'chat-alert')).toHaveLength(1);
    });

    expect((byTestId(root, 'message-input')[0] as HTMLTextAreaElement).value).toBe(
      'Synthetic question',
    );
    expect(server.calls.filter((call) => call.startsWith('send'))).toHaveLength(1);
  });

  it('§9.1: locks the input for an agent that is being deleted', async () => {
    const { fixture, root, type } = await render((server) => {
      server.answers['send'] = err('chat.agent-deleting');
    });
    await type('Synthetic question');

    byTestId(root, 'send')[0]?.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect((byTestId(root, 'message-input')[0] as HTMLTextAreaElement).disabled).toBe(true);
    });

    expect(byTestId(root, 'dismiss-alert')).toHaveLength(0);
  });

  it('§9.4: streams the answer, then replaces it with the stored message', async () => {
    const { fixture, root, push } = await render((server) => {
      server.state = chatState({ runningRequestId: 'req-9' });
    });

    push('chat.delta', { agentId: 'writer', requestId: 'req-9', append: 'Hel', reset: false });
    push('chat.delta', { agentId: 'writer', requestId: 'req-9', append: 'lo', reset: false });
    await fixture.whenStable();
    expect(byTestId(root, 'streamed-answer')[0]?.textContent?.trim()).toBe('Hello');
    push('chat.message', {
      message: message(5, { requestId: 'req-9', text: 'Hello world' }),
      textOmitted: false,
      toolsOmitted: false,
    });
    await fixture.whenStable();

    expect(byTestId(root, 'streamed-answer')).toHaveLength(0);
    expect(texts(root)).toEqual(['Hello world']);
  });

  it('§11.1: stops the running turn', async () => {
    const { fixture, root, server } = await render((state) => {
      state.state = chatState({ runningRequestId: 'req-9' });
    });

    byTestId(root, 'stop')[0]?.click();
    await fixture.whenStable();

    expect(server.calls).toContain('stop writer');
  });

  it('§9.4: starts fresh after a pause without a choice card', async () => {
    const { fixture, root, server, type } = await render((state) => {
      state.history = [message(1)];
      state.state = chatState({ paused: true });
    });

    expect(byTestId(root, 'pause-choice')).toHaveLength(0);
    expect(texts(root)).toEqual(['Synthetic text 1']);
    await type('Synthetic question');
    byTestId(root, 'send')[0]?.click();
    await fixture.whenStable();

    expect(server.calls).toContain('send writer new Synthetic question');
  });

  it('§2.2: shows a failed container and tries it again', async () => {
    const failed = { ...STOPPED, state: 'error', cause: 'setup-agent', during: 'start' };
    const { fixture, root, server } = await render((state) => {
      state.state = chatState({ container: failed, setupOutput: ['npm: not found'] });
    });
    expect(byTestId(root, 'setup-output')).toHaveLength(1);

    byTestId(root, 'retry-container')[0]?.click();
    await fixture.whenStable();

    expect(server.calls).toContain('retryContainer writer');
  });

  it('§11.1: sends the prompt of a failed answer again', async () => {
    const { fixture, root, server } = await render((state) => {
      state.history = [
        message(1, { role: 'user', requestId: 'req-1', text: 'Synthetic question' }),
        message(2, { requestId: 'req-1', status: 'failed', errorCode: 'chat.run-failed' }),
      ];
    });

    byTestId(root, 'retry-turn')[0]?.click();
    await fixture.whenStable();

    expect(server.calls).toContain('send writer continue Synthetic question');
  });

  it('labels search and app settings separately in the chat menu', async () => {
    const { fixture, root } = await render();
    byTestId(root, 'chat-menu')[0]?.click();
    await fixture.whenStable();
    const menu = byTestId(document.body, 'menu')[0];
    expect(menu?.querySelector('[href="/search"]')?.textContent?.trim()).toBe('Suche');
    expect(menu?.querySelector('[href="/settings"]')?.textContent?.trim()).toBe(
      'App-Einstellungen',
    );
  });

  it('keeps a path back to chat while a subagent loads and after a failure', async () => {
    const server = fakeServer();
    server.answers['state'] = err('chat.agent-not-found');
    TestBed.configureTestingModule({ providers: pageProviders(server).providers });
    await TestBed.inject(Router).navigate([], { queryParams: { subagent: 'child' } });
    const fixture = TestBed.createComponent(ChatPage);
    fixture.componentRef.setInput('id', 'writer');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('nav a')?.getAttribute('href')).toBe('/agents/writer');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(byTestId(root, 'chat-failure')).toHaveLength(1);
    });
    expect(root.querySelector('nav a')?.getAttribute('href')).toBe('/agents/writer');
  });

  it('§9.4: starts a new session from the menu', async () => {
    const { fixture, root, server } = await render();

    byTestId(root, 'chat-menu')[0]?.click();
    await fixture.whenStable();
    byTestId(document.body, 'new-session')[0]?.click();
    await fixture.whenStable();

    expect(server.calls).toContain('newSession writer');
  });

  it('§10.4: says why a chat could not open and opens it again on request', async () => {
    const { fixture, root, server } = await render((state) => {
      state.answers['state'] = err('chat.agent-not-found');
    });
    expect(byTestId(root, 'chat-failure')[0]?.textContent).toContain('gibt es nicht mehr');

    delete server.answers['state'];
    byTestId(root, 'reload')[0]?.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(byTestId(root, 'message-input')).toHaveLength(1);
    });
  });

  it('§9.1: asks the server nothing for an ID that cannot be an agent', async () => {
    const { root, server } = await render(() => undefined, 'Not An Agent!');

    expect(byTestId(root, 'chat-failure')).toHaveLength(1);
    expect(server.calls).toEqual([]);
  });

  it('§11.5: reads the history again after a resync', async () => {
    const { fixture, root, server, resync } = await render();
    server.history = [message(1), message(2)];

    resync();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(texts(root)).toHaveLength(2);
    });
  });
});
