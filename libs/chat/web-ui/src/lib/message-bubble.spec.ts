import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ChatMessage } from '@taube-bot/chat/contracts';
import { provideI18n } from '@taube-bot/shared/i18n';
import { byTestId, message } from '../testing';
import { MessageBubble } from './message-bubble';

@Component({
  imports: [MessageBubble],
  template: `<ta-chat-message
    [message]="message"
    [canRetry]="canRetry"
    (retry)="retries = retries + 1"
  />`,
})
class Host {
  message: ChatMessage = message(1);
  canRetry = false;
  retries = 0;
}

async function render(host: Partial<Host>) {
  TestBed.configureTestingModule({ providers: [provideI18n()] });
  const fixture = TestBed.createComponent(Host);
  Object.assign(fixture.componentInstance, host);
  await fixture.whenStable();
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

describe('MessageBubble', () => {
  it('§11.1: shows the text of an answer as plain text, never as HTML', async () => {
    const { root } = await render({ message: message(1, { text: '<b>bold</b> **x**' }) });

    expect(byTestId(root, 'message-text')[0]?.textContent?.trim()).toBe('<b>bold</b> **x**');
    expect(root.querySelector('b')).toBeNull();
  });

  it('§11.1: labels a prompt that came from a routine or from sub-agents', async () => {
    const routine = await render({ message: message(1, { role: 'user', kind: 'routine' }) });
    expect(byTestId(routine.root, 'kind-label')).toHaveLength(1);
    TestBed.resetTestingModule();

    const typed = await render({ message: message(2, { role: 'user' }) });
    expect(byTestId(typed.root, 'kind-label')).toHaveLength(0);
  });

  it('§11.1: labels the agent answer returning sub-agent feedback', async () => {
    const { root } = await render({ message: message(1, { role: 'agent', kind: 'subagent' }) });
    expect(byTestId(root, 'kind-label')).toHaveLength(1);
  });

  it('§11.1: says why an answer was aborted', async () => {
    const { root } = await render({
      message: message(1, { status: 'aborted', abortReason: 'time-limit' }),
    });

    expect(byTestId(root, 'aborted')).toHaveLength(1);
  });

  it('§11.1: folds the tool calls away and counts the ones the server left out', async () => {
    const tool = { title: 'Read file', kind: 'read', status: 'completed' };
    const { root } = await render({
      message: message(1, { tools: [tool, tool], omittedTools: 3 }),
    });

    const details = byTestId(root, 'tool-calls')[0] as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(details.querySelectorAll('li')).toHaveLength(3);
    expect(byTestId(root, 'tools-omitted')).toHaveLength(1);
  });

  it('§11.1: offers "Erneut versuchen" only for the answer that may be retried', async () => {
    const failed = message(1, { status: 'failed', errorCode: 'chat.run-failed' });
    const other = await render({ message: failed });
    expect(byTestId(other.root, 'turn-error')).toHaveLength(1);
    expect(byTestId(other.root, 'retry-turn')).toHaveLength(0);
    TestBed.resetTestingModule();

    const newest = await render({ message: failed, canRetry: true });
    byTestId(newest.root, 'retry-turn')[0]?.click();

    expect(newest.fixture.componentInstance.retries).toBe(1);
  });

  it('§10.4: shows an unclear dispatch as a warning, not as a plain failure', async () => {
    const { root } = await render({
      message: message(1, { status: 'failed', errorCode: 'chat.dispatch-uncertain' }),
    });

    expect(byTestId(root, 'turn-error')[0]?.dataset['kind']).toBe('uncertain');
  });

  it('§10.4: offers "Erneut versuchen" for the newest unclear dispatch, as the comment says', async () => {
    const { root } = await render({
      message: message(1, { status: 'failed', errorCode: 'chat.dispatch-uncertain' }),
      canRetry: true,
    });

    expect(byTestId(root, 'turn-error')[0]?.dataset['kind']).toBe('uncertain');
    expect(byTestId(root, 'retry-turn')).toHaveLength(1);
  });

  it('§9.4: shows a notice through its code', async () => {
    const { root } = await render({
      message: message(1, { role: 'notice', kind: null, text: '', errorCode: 'chat.stop-failed' }),
    });

    expect(byTestId(root, 'notice')).toHaveLength(1);
  });
});
