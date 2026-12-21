import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { QUEUE_CONTENT_MAX_BYTES } from '@taube-bot/queue/contracts';
import { provideI18n } from '@taube-bot/shared/i18n';
import { byTestId } from '../testing';
import { ChatComposer, type ComposerBlock } from './chat-composer';

@Component({
  imports: [ChatComposer],
  template: `<ta-chat-composer
    [agentName]="name"
    [(draft)]="draft"
    [running]="running"
    [sending]="sending"
    [blocked]="blocked"
    (send)="sent.push($event)"
    (stop)="stops = stops + 1"
  />`,
})
class Host {
  name = 'Writer';
  draft = '';
  running = false;
  sending = false;
  blocked: ComposerBlock | null = null;
  readonly sent: string[] = [];
  stops = 0;
}

async function render(host: Partial<Host> = {}) {
  TestBed.configureTestingModule({ providers: [provideI18n()] });
  const fixture = TestBed.createComponent(Host);
  Object.assign(fixture.componentInstance, host);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const input = () => byTestId(root, 'message-input')[0] as HTMLTextAreaElement;
  const send = () => byTestId(root, 'send')[0] as HTMLButtonElement;
  const type = async (text: string) => {
    input().value = text;
    input().dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  return { fixture, root, input, send, type, host: fixture.componentInstance };
}

describe('ChatComposer', () => {
  it('§11.1: sends the text and leaves it in the field until the page empties it', async () => {
    const { send, type, host } = await render();
    expect(send().disabled).toBe(true);

    await type('Synthetic question');
    send().click();

    expect(host.sent).toEqual(['Synthetic question']);
    expect(host.draft).toBe('Synthetic question');
  });

  it('§11.1: does not send a blank text', async () => {
    const { send, type } = await render();

    await type('   ');

    expect(send().disabled).toBe(true);
  });

  it('§11.1: shows "Stopp" only while a turn runs', async () => {
    const idle = await render();
    expect(byTestId(idle.root, 'stop')).toHaveLength(0);
    TestBed.resetTestingModule();

    const running = await render({ running: true });
    byTestId(running.root, 'stop')[0]?.click();

    expect(running.host.stops).toBe(1);
  });

  it('§2.3: refuses a text over the size the queue takes and names the limit', async () => {
    const { send, root, type } = await render();

    await type('x'.repeat(QUEUE_CONTENT_MAX_BYTES + 1));

    expect(send().disabled).toBe(true);
    expect(byTestId(root, 'draft-too-long')).toHaveLength(1);
  });

  it('§2.3: counts bytes, not characters, against the limit', async () => {
    const { send, type } = await render();

    await type('ä'.repeat(QUEUE_CONTENT_MAX_BYTES / 2 + 1));

    expect(send().disabled).toBe(true);
  });

  it.each(['offline', 'deleting'] as const)('§9.1: locks the field while %s', async (blocked) => {
    const { input, send, root, type } = await render({ blocked, draft: 'Synthetic question' });

    expect(input().disabled).toBe(true);
    expect(send().disabled).toBe(true);
    expect(byTestId(root, 'composer-blocked')).toHaveLength(1);
    await type('more');
    expect(send().disabled).toBe(true);
  });

  it('§11.1: does not send twice while a message is on its way', async () => {
    const { send } = await render({ draft: 'Synthetic question', sending: true });

    expect(send().disabled).toBe(true);
  });
});
