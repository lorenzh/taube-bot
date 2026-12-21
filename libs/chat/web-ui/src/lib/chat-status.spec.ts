import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ChatContainer } from '@taube-bot/chat/contracts';
import type { FailureCause, StartPhase } from '@taube-bot/runtime/contracts';
import { provideI18n } from '@taube-bot/shared/i18n';
import { byTestId, FORMAT, message, STOPPED } from '../testing';
import { AgentList } from './agent-list';
import type { AgentRowView } from './agent-row-view';
import { ChatTimeline } from './chat-timeline';
import { ContainerError } from './container-error';
import { ContainerStatus } from './container-status';
import { StartProgress } from './start-progress';

const ROW: AgentRowView = {
  id: 'writer',
  name: 'Writer',
  taube: false,
  backend: 'Claude',
  mode: 'orchestrator',
  container: STOPPED,
  lastText: 'Synthetic last message',
  timeLabel: '09:41',
};

@Component({
  imports: [AgentList, StartProgress, ContainerError, ContainerStatus, ChatTimeline],
  template: `
    <ta-agent-list [rows]="rows" [containersUnavailable]="unavailable" />
    <ta-start-progress [phase]="phase" [hasWaiting]="waiting" />
    <ta-container-error
      [cause]="cause"
      [during]="during"
      [setupOutput]="output"
      (retry)="retries = retries + 1"
    />
    <ta-container-status [container]="container" />
    <ta-chat-timeline
      [messages]="messages"
      [format]="format"
      [streamed]="streamed"
      [retryId]="2"
      [hasOlder]="hasOlder"
      (loadOlder)="older = older + 1"
      (retry)="retries = retries + 1"
    />
  `,
})
class Host {
  rows: AgentRowView[] = [ROW];
  unavailable = false;
  phase: StartPhase | null = 'setup-global';
  waiting = true;
  cause: FailureCause | null = 'setup-agent';
  during = 'start' as const;
  output = ['npm: not found', 'exit 127'];
  container: ChatContainer = { ...STOPPED, state: 'error', cause: 'login-missing' };
  messages = [
    message(1, { role: 'user' }),
    message(2, { status: 'failed', errorCode: 'chat.run-failed' }),
  ];
  format = FORMAT;
  streamed: string | null = 'Partial answer';
  hasOlder = true;
  retries = 0;
  older = 0;
}

async function render(host: Partial<Host> = {}) {
  TestBed.configureTestingModule({ providers: [provideI18n(), provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  Object.assign(fixture.componentInstance, host);
  await fixture.whenStable();
  return { root: fixture.nativeElement as HTMLElement, host: fixture.componentInstance };
}

describe('AgentList', () => {
  it('§11.1: links every agent to its chat and shows backend and last message', async () => {
    const { root } = await render();

    const link = byTestId(root, 'agent-link')[0] as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/agents/writer');
    expect(byTestId(root, 'agent-name')[0]?.textContent).toContain('Writer');
    expect(byTestId(root, 'agent-meta')[0]?.textContent).toContain('Claude');
    expect(byTestId(root, 'agent-last')[0]?.textContent).toContain('Synthetic last message');
  });

  it('§11.1: counts the sub-agents that run beside an agent', async () => {
    const container = { ...STOPPED, state: 'working', subagents: 2 } as ChatContainer;

    const { root } = await render({ rows: [{ ...ROW, container }] });

    expect(byTestId(root, 'agent-subagents')).toHaveLength(1);
  });

  it('§2.1: hints that no container starts while the server has no launcher', async () => {
    const hidden = await render();
    expect(byTestId(hidden.root, 'containers-unavailable')).toHaveLength(0);
    TestBed.resetTestingModule();

    const shown = await render({ unavailable: true });

    expect(byTestId(shown.root, 'containers-unavailable')).toHaveLength(1);
  });
});

describe('StartProgress', () => {
  it('§2.2: marks the steps before the phase done, the phase active, the rest pending', async () => {
    const { root } = await render({ phase: 'setup-global' });

    const steps = [...(byTestId(root, 'start-progress')[0]?.querySelectorAll('li') ?? [])];
    const states = steps.map((item) => item.dataset['state']);
    expect(states).toEqual(['done', 'done', 'done', 'done', 'active', 'pending']);
  });

  it('§2.3: says a message waits for the container only when one does', async () => {
    const some = await render();
    expect(byTestId(some.root, 'start-waiting')).toHaveLength(1);
    TestBed.resetTestingModule();

    const none = await render({ waiting: false });

    expect(byTestId(none.root, 'start-waiting')).toHaveLength(0);
  });
});

describe('ContainerError', () => {
  it('§2.2: offers "Erneut versuchen" and folds the setup output away as plain text', async () => {
    const { root, host } = await render({ output: ['<b>npm</b>: not found'] });

    byTestId(root, 'retry-container')[0]?.click();

    expect(host.retries).toBe(1);
    const output = byTestId(root, 'setup-output')[0] as HTMLDetailsElement;
    expect(output.open).toBe(false);
    expect(output.querySelector('pre')?.textContent).toBe('<b>npm</b>: not found');
    expect(output.querySelector('b')).toBeNull();
  });

  it('§2.2: shows the setup output without terminal colour and cursor codes', async () => {
    const esc = String.fromCharCode(0x1b);
    const { root } = await render({
      output: [`${esc}[31mnpm ERR!${esc}[0m not found`, 'next line'],
    });

    const output = byTestId(root, 'setup-output')[0];
    expect(output?.querySelector('pre')?.textContent).toBe('npm ERR! not found\nnext line');
  });

  it('§2.2: shows no output section when the setup printed nothing', async () => {
    const { root } = await render({ output: [] });

    expect(byTestId(root, 'setup-output')).toHaveLength(0);
  });
});

describe('ContainerStatus', () => {
  it('§11.1: marks the state of the container on its element', async () => {
    const { root } = await render();

    const states = byTestId(root, 'container-status').map((item) => item.dataset['state']);
    expect(states).toContain('error');
  });
});

describe('ChatTimeline', () => {
  it('§11.1: asks for the older page and offers "Erneut versuchen" for the marked answer', async () => {
    const { root, host } = await render();

    byTestId(root, 'load-older')[0]?.click();
    byTestId(root, 'retry-turn')[0]?.click();

    expect(host.older).toBe(1);
    expect(host.retries).toBe(1);
  });

  it('§9.4: shows the answer that streams in as plain text', async () => {
    const { root } = await render({ streamed: '<i>partial</i>' });

    const streamed = byTestId(root, 'streamed-answer')[0];
    expect(streamed?.textContent?.trim()).toBe('<i>partial</i>');
    expect(streamed?.querySelector('i')).toBeNull();
  });

  it('§11.1: is a log that a screen reader announces politely', async () => {
    const { root } = await render();

    const log = root.querySelector('ta-chat-timeline');
    expect(log?.getAttribute('role')).toBe('log');
    expect(log?.getAttribute('aria-live')).toBe('polite');
  });

  it('§11.1: hides the button for older messages when the history starts here', async () => {
    const { root } = await render({ hasOlder: false });

    expect(byTestId(root, 'load-older')).toHaveLength(0);
  });
});
