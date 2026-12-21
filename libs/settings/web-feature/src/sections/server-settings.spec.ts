import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { err, ok } from '@taube-bot/shared/contracts';
import { ServerSettings } from './server-settings';
import {
  byTestId,
  FakeSocket,
  type ServerFakes,
  serverProviders,
  serverView,
  untilTextsLoaded,
} from '../testing';

type Save = ServerFakes['api']['save'];

interface Setup {
  readonly view?: ReturnType<typeof serverView>;
  readonly save?: ReturnType<typeof vi.fn<Save>>;
}

async function render({ view = serverView(), save }: Setup = {}) {
  const sockets: FakeSocket[] = [];
  const saveFn = save ?? vi.fn<Save>().mockResolvedValue(ok(view));
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      ...serverProviders({
        sockets,
        api: { load: () => Promise.resolve(ok(view)), save: saveFn },
      }),
    ],
  });
  const fixture = TestBed.createComponent(ServerSettings);
  await untilTextsLoaded(fixture);
  const element = fixture.nativeElement as HTMLElement;
  const socket = () => sockets[0] as FakeSocket;
  const online = async () => {
    socket().greet();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(element, 'server-offline')).toHaveLength(0);
    });
  };
  const field = (label: string) =>
    [...element.querySelectorAll('label')]
      .find((candidate) => candidate.textContent?.includes(label))
      ?.querySelector('input') as HTMLInputElement;
  const type = async (label: string, value: string) => {
    const input = field(label);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    // A person's typing and the commit (Enter, blur) are separate moments: the field is rendered between.
    fixture.detectChanges();
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  };
  return { fixture, element, socket, online, field, type, save: saveFn };
}

describe('ServerSettings', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('.cdk-overlay-container').forEach((el) => el.remove());
  });

  it('E73, E76: shows the values from the server, read-only until the connection is up', async () => {
    const { fixture, element, online, field } = await render();
    await vi.waitFor(() => expect(field('Ruhezeit')?.value).toBe('20'));

    expect(byTestId(element, 'server-offline')[0]?.textContent).toContain('nur lesbar');
    expect(field('Ruhezeit').disabled).toBe(true);
    expect(field('Laufende Container').disabled).toBe(true);

    await online();
    fixture.detectChanges();
    expect(field('Ruhezeit').disabled).toBe(false);
  });

  it('E73: the browser going offline makes the area read-only again, with the values kept', async () => {
    const { fixture, online, field } = await render();
    await vi.waitFor(() => expect(field('Ruhezeit')?.value).toBe('20'));
    await online();

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    fixture.detectChanges();

    expect(field('Ruhezeit').disabled).toBe(true);
    expect(field('Ruhezeit').value).toBe('20');
  });

  it('E72, E76: an idle time from 5 to 120 minutes is sent to the server', async () => {
    const { online, field, type, save } = await render();
    await vi.waitFor(() => expect(field('Ruhezeit')?.value).toBe('20'));
    await online();

    await type('Ruhezeit', '45');

    expect(save).toHaveBeenCalledWith({ idleMinutes: 45 });
  });

  it.each(['4', '121', 'abc', '12.5'])(
    'E76: refuses the idle time %s with a hint and sends nothing',
    async (text) => {
      const { element, online, field, type, save } = await render();
      await vi.waitFor(() => expect(field('Ruhezeit')?.value).toBe('20'));
      await online();

      await type('Ruhezeit', text);

      expect(save).not.toHaveBeenCalled();
      expect(byTestId(element, 'range-hint')[0]?.textContent).toContain('von 5 bis 120');
    },
  );

  it('E72, §8.4: a number of containers that does not fit the memory budget is refused before sending', async () => {
    const { element, fixture, online, field, type, save } = await render();
    await vi.waitFor(() => expect(field('Ruhezeit')?.value).toBe('20'));
    await online();

    await type('Laufende Container', '3');
    fixture.detectChanges();

    expect(save).toHaveBeenCalledTimes(0);
    expect(byTestId(element, 'failure')[0]?.textContent).toContain('übersteigt das Budget');
    expect(field('Laufende Container').value).toBe('2');
  });

  it('E73, E74: a change from another device shows up without a reload', async () => {
    const { fixture, socket, online, field } = await render();
    await vi.waitFor(() => expect(field('Ruhezeit')?.value).toBe('20'));
    await online();

    socket().changed(1, serverView({ idleMinutes: 90, revision: 1 }));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(field('Ruhezeit').value).toBe('90');
  });

  it('E72: shows a failed save as text and keeps the old value', async () => {
    const save = vi.fn<Save>().mockResolvedValue(err('settings.save-failed'));
    const { fixture, element, online, field, type } = await render({ save });
    await vi.waitFor(() => expect(field('Ruhezeit')?.value).toBe('20'));
    await online();

    await type('Ruhezeit', '30');
    fixture.detectChanges();

    expect(byTestId(element, 'failure')[0]?.textContent).toContain('nicht gespeichert');
    expect(field('Ruhezeit').value).toBe('20');
  });

  it.each(['settings.conflict', 'settings.host-unavailable', 'settings.save-failed'])(
    'E72: after the answer %s the refused number is not left in the field',
    async (code) => {
      const save = vi.fn<Save>().mockResolvedValue(err(code));
      const { fixture, online, field, type } = await render({ save });
      await vi.waitFor(() => expect(field('Ruhezeit')?.value).toBe('20'));
      await online();

      await type('Ruhezeit', '30');
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(field('Ruhezeit').value).toBe('20');
      });
    },
  );

  it('E72, §8.4: a memory the budget refuses is not left selected in the memory sheet', async () => {
    const { fixture, element, online, field, save } = await render();
    await vi.waitFor(() => expect(field('Ruhezeit')?.value).toBe('20'));
    await online();
    const row = element.querySelector<HTMLButtonElement>('ta-select-row button');
    if (!row) throw new Error('memory row missing');
    const before = row.textContent;
    row.click();
    await fixture.whenStable();
    const options = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-testid="select-option"]'),
    ];

    options[options.length - 1]?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(save).not.toHaveBeenCalled();
    expect(byTestId(element, 'failure')[0]?.textContent).toContain('übersteigt das Budget');
    expect(row.textContent).toBe(before);
  });

  it('§8.4: with an unknown host memory the memory row is locked and says why', async () => {
    const { element, online, field } = await render({ view: serverView({}, null) });
    await vi.waitFor(() => expect(field('Ruhezeit')?.value).toBe('20'));
    await online();

    expect(byTestId(element, 'memory-notes')[0]?.textContent).toContain('nicht bekannt');
    expect(field('Laufende Container').value).toBe('2');
    expect(field('Laufende Container').disabled).toBe(true);
    expect(field('Ruhezeit').disabled).toBe(false);
  });

  it('§8.4: below 3 GB the page names the suggested number of Taube sessions', async () => {
    const { element, field } = await render({
      view: serverView({ memoryPerContainerMib: 2048 }),
    });
    await vi.waitFor(() => expect(field('Ruhezeit')?.value).toBe('20'));

    expect(byTestId(element, 'memory-notes')[0]?.textContent).toContain('Taube-Sessions');
  });
});
