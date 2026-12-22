import { TestBed } from '@angular/core/testing';
import { err } from '@taube-bot/shared/contracts';
import { agent, byTestId, chatState, fakeServer, message, pageProviders } from '../testing';
import AgentListPage from './agent-list.page';

async function render(
  configure: (server: ReturnType<typeof fakeServer>) => void = () => undefined,
) {
  const server = fakeServer();
  configure(server);
  const { providers, push, resync } = pageProviders(server);
  TestBed.configureTestingModule({ providers });
  const fixture = TestBed.createComponent(AgentListPage);
  const root = fixture.nativeElement as HTMLElement;
  await vi.waitFor(async () => {
    await fixture.whenStable();
    expect(
      byTestId(root, 'list-failure').length + byTestId(root, 'agent-row').length,
    ).toBeGreaterThan(0);
  });
  return { fixture, root, server, push, resync };
}

describe('AgentListPage', () => {
  it('§11.1: lists the agents with their last message under the heading "Agents"', async () => {
    const { fixture, root } = await render((server) => {
      server.agents = [agent('writer', 'Writer'), agent('coder', 'Coder')];
      server.history = [message(1, { text: 'Synthetic last words' })];
    });

    // The texts of the scope come through a dynamic import.
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(root.querySelector('h2')?.textContent?.trim()).toBe('Agents');
      expect(root.querySelector('a[aria-label="Bot erstellen"]')?.getAttribute('href')).toBe(
        '/create-agent',
      );
    });
    expect(byTestId(root, 'agent-name').map((name) => name.textContent?.trim())).toEqual([
      'Writer',
      'Coder',
    ]);
    expect(byTestId(root, 'agent-last')[0]?.textContent).toContain('Synthetic last words');
  });

  it('§2.1: hints that no container starts when the server has no launcher', async () => {
    const { root } = await render((server) => {
      server.state = chatState({ containersAvailable: false });
    });

    expect(byTestId(root, 'containers-unavailable')).toHaveLength(1);
  });

  it('§11.5: follows the container of an agent while the page is open', async () => {
    const { fixture, root, push } = await render();

    push('chat.container', {
      agentId: 'writer',
      container: { state: 'working', phase: null, cause: null, during: null, subagents: 2 },
    });
    await fixture.whenStable();

    expect(byTestId(root, 'container-status')[0]?.dataset['state']).toBe('working');
    expect(byTestId(root, 'agent-subagents')).toHaveLength(1);
  });

  it('§10.4: says why the list could not load and loads it again on request', async () => {
    const { fixture, root, server } = await render((state) => {
      state.answers['agents'] = err('chat-client.network');
    });
    expect(byTestId(root, 'list-failure')[0]?.textContent).toContain('antwortet nicht');

    delete server.answers['agents'];
    byTestId(root, 'reload')[0]?.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(byTestId(root, 'agent-row')).toHaveLength(1);
    });
  });
});
