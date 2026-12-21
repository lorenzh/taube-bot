import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { provideI18n } from '@taube-bot/shared/i18n';
import { NumberRow } from './number-row';

@Component({
  imports: [NumberRow],
  template: `<ta-number-row
    [label]="label"
    [unit]="unit"
    [value]="value()"
    [min]="5"
    [max]="120"
    [disabled]="disabled()"
    [refusals]="refusals()"
    (committed)="sent.push($event)"
  />`,
})
class Host {
  readonly label = 'Idle';
  readonly unit = 'min';
  readonly value = signal(20);
  readonly disabled = signal(false);
  readonly refusals = signal(0);
  readonly sent: number[] = [];
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const input = element.querySelector('input') as HTMLInputElement;
  const enter = async (text: string) => {
    input.value = text;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  };
  return { fixture, element, input, enter };
}

describe('NumberRow', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideI18n()] });
    // The texts belong to the scope of settings-web-feature; this library only knows the key.
    TestBed.inject(TranslocoService).setTranslation(
      { settings: { numberRow: { range: 'Ganze Zahl von {{min}} bis {{max}}' } } },
      'de',
    );
  });

  it.each([['5'], ['120'], [' 45 ']])('E76: sends %p, which is in range', async (text) => {
    const { fixture, enter } = await render();

    await enter(text);

    expect(fixture.componentInstance.sent).toEqual([Number(text)]);
  });

  it.each([['4'], ['121'], ['20.5'], ['abc'], [''], ['20 min'], ['1e2']])(
    'E76: does not send %p, shows the range and keeps no clamped value',
    async (text) => {
      const { fixture, element, enter } = await render();

      await enter(text);

      expect(fixture.componentInstance.sent).toEqual([]);
      expect(element.querySelector('[data-testid="range-hint"]')?.textContent).toContain('5');
      expect(element.querySelector('[data-testid="range-hint"]')?.textContent).toContain('120');
    },
  );

  it('does not send the value it already has', async () => {
    const { fixture, enter } = await render();

    await enter('20');

    expect(fixture.componentInstance.sent).toEqual([]);
  });

  it('shows a value that changed on another device, and drops a hint about an old entry', async () => {
    const { fixture, element, input, enter } = await render();
    await enter('4');

    fixture.componentInstance.value.set(90);
    await fixture.whenStable();

    expect(input.value).toBe('90');
    expect(element.querySelector('[data-testid="range-hint"]')).toBeNull();
  });

  it('E72: shows the stored value again when the parent counts a refusal of the entry', async () => {
    const { fixture, input, enter } = await render();
    await enter('45');
    expect(fixture.componentInstance.sent).toEqual([45]);
    expect(input.value).toBe('45');

    fixture.componentInstance.refusals.set(1);
    await fixture.whenStable();

    expect(input.value).toBe('20');
  });

  it('E73: a disabled row cannot be edited', async () => {
    const { fixture, input } = await render();

    fixture.componentInstance.disabled.set(true);
    await fixture.whenStable();

    expect(input.disabled).toBe(true);
  });
});
