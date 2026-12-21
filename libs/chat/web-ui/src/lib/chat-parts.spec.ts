import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { SendMode, WaitingEntry } from '@taube-bot/chat/contracts';
import { provideI18n } from '@taube-bot/shared/i18n';
import { byTestId } from '../testing';
import { ChatAlert } from './chat-alert';
import { PauseChoice } from './pause-choice';
import { WaitingList } from './waiting-list';

const entry = (id: string): WaitingEntry =>
  ({
    requestId: id,
    kind: 'message',
    content: `Waiting ${id}`,
    createdAt: '2026-03-01T10:00:00.000Z',
  }) as WaitingEntry;

@Component({
  imports: [WaitingList, PauseChoice, ChatAlert],
  template: `
    <ta-waiting-list [entries]="entries" [total]="total" (discard)="discarded.push($event)" />
    <ta-pause-choice [(mode)]="mode" [since]="since" />
    <ta-chat-alert [code]="code" (dismissed)="dismissals = dismissals + 1" />
  `,
})
class Host {
  since = 'vor 14 Std.';
  entries: WaitingEntry[] = [entry('a'), entry('b')];
  total = 2;
  mode: SendMode = 'continue';
  code = 'chat.agent-deleting';
  readonly discarded: string[] = [];
  dismissals = 0;
}

async function render(host: Partial<Host> = {}) {
  TestBed.configureTestingModule({ providers: [provideI18n()] });
  const fixture = TestBed.createComponent(Host);
  Object.assign(fixture.componentInstance, host);
  await fixture.whenStable();
  return { fixture, root: fixture.nativeElement as HTMLElement, host: fixture.componentInstance };
}

describe('WaitingList', () => {
  it('§2.3: lists the waiting messages and discards one by its request', async () => {
    const { root, host } = await render();

    byTestId(root, 'discard')[1]?.click();

    expect(byTestId(root, 'waiting')).toHaveLength(2);
    expect(host.discarded).toEqual(['b']);
  });

  it('§11.1: counts the waiting messages the list does not name', async () => {
    const { root } = await render({ total: 25 });

    expect(byTestId(root, 'waiting-more')).toHaveLength(1);
  });

  it('§11.1: shows nothing when no message waits', async () => {
    const { root } = await render({ entries: [], total: 0 });

    expect(byTestId(root, 'waiting-list')).toHaveLength(0);
  });
});

describe('PauseChoice', () => {
  it('§9.4: preselects "Fortsetzen" and lets the user pick "Neu beginnen"', async () => {
    const { fixture, root, host } = await render();
    const radio = (id: string) => byTestId(root, id)[0] as HTMLInputElement;
    expect(radio('mode-continue').checked).toBe(true);

    radio('mode-new').click();
    await fixture.whenStable();

    expect(host.mode).toBe('new');
    expect(radio('mode-new').checked).toBe(true);
  });
});

describe('ChatAlert', () => {
  it('§9.1: keeps the message of a deleted agent, without a way to dismiss it', async () => {
    const { root } = await render();

    expect(byTestId(root, 'chat-alert')).toHaveLength(1);
    expect(byTestId(root, 'dismiss-alert')).toHaveLength(0);
  });

  it('§10.4: lets the user dismiss any other failure', async () => {
    const { root, host } = await render({ code: 'chat.dispatch-failed' });

    byTestId(root, 'dismiss-alert')[0]?.click();

    expect(host.dismissals).toBe(1);
  });
});
