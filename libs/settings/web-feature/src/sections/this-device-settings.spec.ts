import { TestBed } from '@angular/core/testing';
import { DEVICE_SETTINGS_KEY } from '@taube-bot/settings/web-data-access';
import { provideI18n } from '@taube-bot/shared/i18n';
import { ThisDeviceSettings } from './this-device-settings';
import { byTestId, untilTextsLoaded } from '../testing';

async function render() {
  TestBed.configureTestingModule({ providers: [provideI18n()] });
  const fixture = TestBed.createComponent(ThisDeviceSettings);
  await untilTextsLoaded(fixture);
  const element = fixture.nativeElement as HTMLElement;
  const row = (label: string) =>
    [...element.querySelectorAll('button')].find((button) =>
      button.textContent?.trim().startsWith(label),
    );
  const choose = async (rowLabel: string, optionLabel: string) => {
    row(rowLabel)?.click();
    await fixture.whenStable();
    const option = [...document.querySelectorAll<HTMLElement>('[role="radio"]')].find(
      (candidate) => candidate.querySelector('[data-label]')?.textContent?.trim() === optionLabel,
    );
    option?.click();
    await fixture.whenStable();
  };
  const toggle = (label: string) =>
    [...element.querySelectorAll<HTMLLabelElement>('label')]
      .find((candidate) => candidate.textContent?.includes(label))
      ?.querySelector<HTMLInputElement>('input');
  const stored = () => JSON.parse(localStorage.getItem(DEVICE_SETTINGS_KEY) ?? '{}') as unknown;
  return { fixture, element, row, choose, toggle, stored };
}

describe('ThisDeviceSettings', () => {
  beforeEach(() => {
    localStorage.clear();
    // jsdom has no matchMedia; the design store asks it for the device's colour scheme.
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.querySelectorAll('.cdk-overlay-container').forEach((el) => el.remove());
  });

  it('only prompts on a click and needs a fresh offer after dismissal', async () => {
    const { fixture, row } = await render();
    expect(row('App installieren')).toBeUndefined();

    const prompt = vi.fn().mockResolvedValue({ outcome: 'dismissed', platform: '' });
    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt });
    window.dispatchEvent(offer);
    await fixture.whenStable();
    expect(offer.defaultPrevented).toBe(true);
    expect(prompt).not.toHaveBeenCalled();

    const button = row('App installieren');
    button?.click();
    button?.click();
    await fixture.whenStable();
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(row('App installieren')).toBeUndefined();

    window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt }));
    await fixture.whenStable();
    expect(row('App installieren')).toBeDefined();
    window.dispatchEvent(new Event('appinstalled'));
    await fixture.whenStable();
    expect(row('App installieren')).toBeUndefined();
  });

  it('reports a rejected prompt and clears the error on a fresh offer', async () => {
    const { fixture, element, row } = await render();
    const prompt = vi.fn().mockRejectedValue(new DOMException('Unavailable', 'NotAllowedError'));
    window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt }));
    await fixture.whenStable();
    row('App installieren')?.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element.textContent).toContain('Installation konnte nicht gestartet werden.');
    });
    window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt }));
    await fixture.whenStable();
    expect(element.textContent).not.toContain('Installation konnte nicht gestartet werden.');
    expect(row('App installieren')).toBeDefined();
  });

  it('E75, §11.3: shows the settings of this device with their defaults, in German at first', async () => {
    const { element, row, toggle } = await render();

    expect(element.querySelector('h3')?.textContent?.trim()).toBe('Dieses Gerät');
    expect(row('Design')?.textContent).toContain('System');
    expect(row('Zeitzone der Anzeige')?.textContent).toContain('wie Server');
    expect(row('Datumsformat')?.textContent).toContain('nach Sprache');
    expect(toggle('Tool-Aufrufe')?.checked).toBe(true);
    expect(toggle('Enter sendet')?.checked).toBe(true);
  });

  it('E75, §11.3: a chosen date format changes the example at once and is stored on the device', async () => {
    const { fixture, element, choose, stored } = await render();

    await choose('Datumsformat', 'JJJJ-MM-TT');
    fixture.detectChanges();

    const example = byTestId(element, 'format-example')[0]?.textContent ?? '';
    expect(example).toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(stored()).toMatchObject({ dateFormat: 'yyyy-MM-dd' });
  });

  it('E75, §11.3: a chosen display time zone is stored and offered next to the server and device zone', async () => {
    const { row, choose, stored } = await render();

    await choose('Zeitzone der Anzeige', 'Europe/Berlin');

    expect(stored()).toMatchObject({ displayTimeZone: 'Europe/Berlin' });
    expect(row('Zeitzone der Anzeige')?.textContent).toContain('Europe/Berlin');
  });

  it('E75, §11.3: the two chat switches are stored on the device', async () => {
    const { fixture, toggle, stored } = await render();

    toggle('Tool-Aufrufe')?.click();
    toggle('Enter sendet')?.click();
    await fixture.whenStable();

    expect(stored()).toMatchObject({ toolCallsCollapsed: false, enterSends: false });
  });

  it('§10.4, §11.3: choosing English switches the texts of this section at once', async () => {
    const { fixture, element, choose } = await render();

    await choose('Sprache', 'English');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element.querySelector('h3')?.textContent?.trim()).toBe('This device');
    });
  });
});
