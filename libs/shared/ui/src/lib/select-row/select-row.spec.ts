import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideI18n } from '@taube-bot/shared/i18n';
import { SelectRow } from './select-row';
import type { SelectOption } from './select-option';

const THEMES = [
  { value: 'system', label: 'System', description: 'Folgt dem Gerät' },
  { value: 'light', label: 'Hell', description: 'Immer hell' },
  { value: 'dark', label: 'Dunkel', description: 'Immer dunkel' },
] as const satisfies readonly SelectOption[];

// Synthetic long list, as long as a list of time zones would be.
const ZONES: readonly SelectOption[] = [
  'Africa/Cairo',
  'America/New_York',
  'America/Sao_Paulo',
  'Asia/Kolkata',
  'Asia/Tokyo',
  'Australia/Sydney',
  'Europe/Berlin',
  'Europe/Lisbon',
  'Europe/London',
  'Europe/Paris',
  'Pacific/Auckland',
  'UTC',
  'America/Chicago',
].map((zone) => ({ value: zone, label: zone, description: `Zeitzone ${zone}` }));

@Component({
  imports: [SelectRow],
  template: `<ta-select-row
    [label]="label"
    [options]="options()"
    [value]="value()"
    (valueChange)="choose($event)"
    [disabled]="disabled()"
  />`,
})
class Host {
  readonly label = 'Design';
  readonly options = signal<readonly SelectOption[]>(THEMES);
  readonly value = signal('system');
  readonly disabled = signal(false);
  /** A parent that refuses a choice, e.g. a failed save, leaves the value as it is. */
  readonly accepting = signal(true);
  readonly choices: string[] = [];

  choose(value: string): void {
    this.choices.push(value);
    if (this.accepting()) this.value.set(value);
  }
}

async function render(options: readonly SelectOption[] = THEMES, value = 'system') {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.options.set(options);
  fixture.componentInstance.value.set(value);
  await fixture.whenStable();
  const row = (fixture.nativeElement as HTMLElement).querySelector('button');
  if (!row) throw new Error('select row button missing');
  return { fixture, row };
}

async function open(fixture: Awaited<ReturnType<typeof render>>['fixture'], row: HTMLElement) {
  row.click();
  await fixture.whenStable();
  const sheet = document.querySelector<HTMLElement>('[role="dialog"]');
  if (!sheet) throw new Error('sheet did not open');
  return sheet;
}

const optionButtons = (sheet: HTMLElement) => [
  ...sheet.querySelectorAll<HTMLButtonElement>('[data-testid="select-option"]'),
];

const optionLabels = (sheet: HTMLElement) =>
  optionButtons(sheet).map((button) => button.querySelector('[data-label]')?.textContent?.trim());

describe('SelectRow', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideI18n()] }));
  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((el) => el.remove()));

  it('E75: shows the label, the current value and an arrow on a button', async () => {
    const { row } = await render(THEMES, 'dark');

    expect(row.textContent).toContain('Design');
    expect(row.textContent).toContain('Dunkel');
    expect(row.textContent).toContain('›');
  });

  it('E73, E75: a disabled row shows its value but a tap opens no sheet', async () => {
    const { fixture, row } = await render(THEMES, 'dark');
    fixture.componentInstance.disabled.set(true);
    await fixture.whenStable();

    row.click();
    await fixture.whenStable();

    expect(row.disabled).toBe(true);
    expect(row.textContent).toContain('Dunkel');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('E75: a tap opens a bottom sheet with every option and its explanation', async () => {
    const { fixture, row } = await render();

    const sheet = await open(fixture, row);

    expect(sheet.querySelector('hlm-sheet-content')?.getAttribute('data-side')).toBe('bottom');
    expect(optionLabels(sheet)).toEqual(['System', 'Hell', 'Dunkel']);
    expect(sheet.textContent).toContain('Immer dunkel');
  });

  it('E75: marks the current value with a checkmark', async () => {
    const { fixture, row } = await render(THEMES, 'light');

    const sheet = await open(fixture, row);
    const checked = optionButtons(sheet).filter((button) => button.textContent?.includes('✓'));

    expect(checked.map((button) => button.getAttribute('aria-checked'))).toEqual(['true']);
    expect(optionButtons(sheet).map((button) => button.getAttribute('role'))).toEqual([
      'radio',
      'radio',
      'radio',
    ]);
    expect(checked[0]?.textContent).toContain('Hell');
  });

  it('E75: a choice applies at once and closes the sheet', async () => {
    const { fixture, row } = await render();
    const sheet = await open(fixture, row);

    optionButtons(sheet)[2]?.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.value()).toBe('dark');
    expect(row.textContent).toContain('Dunkel');
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  });

  it('E72: a choice the parent refuses leaves the old value on screen', async () => {
    const { fixture, row } = await render();
    fixture.componentInstance.accepting.set(false);
    const sheet = await open(fixture, row);

    optionButtons(sheet)[2]?.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.choices).toEqual(['dark']);
    expect(fixture.componentInstance.value()).toBe('system');
    expect(row.textContent).toContain('System');
    expect(row.textContent).not.toContain('Dunkel');
  });

  it('E75: a short list has no search field', async () => {
    const { fixture, row } = await render();

    const sheet = await open(fixture, row);

    expect(sheet.querySelector('input[type="search"]')).toBeNull();
  });

  it('E75: a long list has a search field at the top that filters the options', async () => {
    const { fixture, row } = await render(ZONES, 'UTC');
    const sheet = await open(fixture, row);
    const search = sheet.querySelector<HTMLInputElement>('input[type="search"]');
    if (!search) throw new Error('search field missing');

    search.value = 'europe/l';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    expect(optionLabels(sheet)).toEqual(['Europe/Lisbon', 'Europe/London']);
  });

  it('E75: a search without matches says so', async () => {
    const { fixture, row } = await render(ZONES, 'UTC');
    const sheet = await open(fixture, row);
    const search = sheet.querySelector<HTMLInputElement>('input[type="search"]');
    if (!search) throw new Error('search field missing');

    search.value = 'Mars/Olympus';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    expect(optionButtons(sheet)).toEqual([]);
    expect(sheet.textContent).toContain('Keine Treffer');
  });
});
