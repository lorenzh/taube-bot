import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ChatContainer, SendMode } from '@taube-bot/chat/contracts';
import { provideSpartanHlm } from '@taube-bot/shared/helm/utils/overlay';
import { provideI18n } from '@taube-bot/shared/i18n';
import { byTestId, STOPPED } from '../testing';
import { ChatHeader } from './chat-header';
import { ChatNotices } from './chat-notices';

@Component({
  imports: [ChatHeader, ChatNotices],
  template: `
    <ta-chat-header [name]="name" [container]="container" (newSession)="sessions = sessions + 1" />
    <ta-chat-notices
      [container]="container"
      [paused]="paused"
      [startsNewSession]="startsNew"
      [(mode)]="mode"
      (retryContainer)="retries = retries + 1"
    />
  `,
})
class Host {
  name = 'Writer';
  container: ChatContainer = STOPPED;
  paused = false;
  startsNew = false;
  mode: SendMode = 'continue';
  sessions = 0;
  retries = 0;
}

async function render(host: Partial<Host> = {}) {
  TestBed.configureTestingModule({
    providers: [provideI18n(), provideRouter([]), provideSpartanHlm()],
  });
  const fixture = TestBed.createComponent(Host);
  Object.assign(fixture.componentInstance, host);
  await fixture.whenStable();
  return { fixture, root: fixture.nativeElement as HTMLElement, host: fixture.componentInstance };
}

const starting: ChatContainer = { ...STOPPED, state: 'starting', phase: 'creating' };
const failed: ChatContainer = { ...STOPPED, state: 'error', cause: 'setup-agent', during: 'start' };

describe('ChatHeader', () => {
  it('§11.1: names the agent, links back to the list and shows its state', async () => {
    const { root } = await render();

    expect(byTestId(root, 'chat-title')[0]?.textContent?.trim()).toBe('Writer');
    expect(byTestId(root, 'back')[0]?.getAttribute('href')).toBe('/');
    expect(byTestId(root, 'container-status')).toHaveLength(1);
  });

  it('returns focus to the trigger on Escape from the menu', async () => {
    const { fixture, root } = await render();
    const trigger = byTestId(root, 'chat-menu')[0];
    trigger?.click();
    await fixture.whenStable();
    const search = document.querySelector<HTMLElement>('[role="menuitem"][href="/search"]');
    search?.focus();
    expect(document.activeElement).toBe(search);
    search?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }),
    );
    await fixture.whenStable();
    expect(byTestId(document.body, 'menu')).toHaveLength(0);
    expect(document.activeElement).toBe(trigger);
  });

  it('§9.4: starts a new session from the menu and closes the menu', async () => {
    const { fixture, root, host } = await render();
    expect(byTestId(document.body, 'menu')).toHaveLength(0);

    byTestId(root, 'chat-menu')[0]?.click();
    await fixture.whenStable();
    byTestId(document.body, 'new-session')[0]?.click();
    await fixture.whenStable();

    expect(host.sessions).toBe(1);
    expect(byTestId(document.body, 'menu')).toHaveLength(0);
  });
});

describe('ChatNotices', () => {
  it('§2.2: shows the steps of a starting container', async () => {
    const { root } = await render({ container: starting });

    expect(byTestId(root, 'start-progress')).toHaveLength(1);
    expect(byTestId(root, 'container-error')).toHaveLength(0);
  });

  it('§2.2: shows a failed container with "Erneut versuchen"', async () => {
    const { root, host } = await render({ container: failed });

    byTestId(root, 'retry-container')[0]?.click();

    expect(host.retries).toBe(1);
  });

  it('§9.4: offers the choice after a pause and passes it on', async () => {
    const { fixture, root, host } = await render({ paused: true });

    (byTestId(root, 'mode-new')[0] as HTMLInputElement).click();
    await fixture.whenStable();

    expect(host.mode).toBe('new');
  });

  it('§9.4: offers no choice when the next message starts a new session anyway', async () => {
    const { root } = await render({ paused: true, startsNew: true });

    expect(byTestId(root, 'pause-choice')).toHaveLength(0);
    expect(byTestId(root, 'next-new-session')).toHaveLength(1);
  });

  it('§11.1: says nothing while the container is ready and nothing is paused', async () => {
    const { root } = await render({ container: { ...STOPPED, state: 'ready' } });

    expect(byTestId(root, 'start-progress')).toHaveLength(0);
    expect(byTestId(root, 'pause-choice')).toHaveLength(0);
    expect(byTestId(root, 'next-new-session')).toHaveLength(0);
  });
});
