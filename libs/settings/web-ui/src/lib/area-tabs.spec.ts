import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AreaTabs, type SettingsArea } from './area-tabs';

const AREAS: readonly SettingsArea[] = [
  { id: 'device', label: 'Dieses Gerät' },
  { id: 'server', label: 'Server' },
];

@Component({
  imports: [AreaTabs],
  template: `<ta-area-tabs
    [label]="label"
    [areas]="areas"
    [active]="active()"
    (selected)="active.set($event)"
  />`,
})
class Host {
  readonly label = 'Bereich';
  readonly areas = AREAS;
  readonly active = signal('device');
}

describe('AreaTabs', () => {
  it('moves focus and selection with arrows, Home and End and keeps one tab stop', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const tabs = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    ];
    tabs[0]?.focus();
    for (const [key, index] of [
      ['ArrowLeft', 1],
      ['ArrowRight', 0],
      ['End', 1],
      ['Home', 0],
    ] as const) {
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await fixture.whenStable();
      expect(document.activeElement).toBe(tabs[index]);
      expect(tabs.filter((tab) => tab.tabIndex === 0)).toEqual([tabs[index]]);
      expect(tabs[index]?.getAttribute('aria-selected')).toBe('true');
    }
  });

  it('E73: marks the active area and switches on a tap', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const tabs = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('[role="tab"]')];
    expect(tabs().map((tab) => tab.getAttribute('aria-selected'))).toEqual(['true', 'false']);

    (tabs()[1] as HTMLElement).click();
    await fixture.whenStable();

    expect(fixture.componentInstance.active()).toBe('server');
    expect(tabs().map((tab) => tab.getAttribute('aria-selected'))).toEqual(['false', 'true']);
  });
});
