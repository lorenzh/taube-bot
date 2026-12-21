import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SwitchRow } from './switch-row';

@Component({
  imports: [SwitchRow],
  template: `<ta-switch-row
    [label]="label"
    [description]="description"
    [(checked)]="on"
    [disabled]="disabled()"
  />`,
})
class Host {
  readonly label = 'Enter sends';
  readonly description = 'Otherwise Enter starts a new line.';
  readonly on = signal(true);
  readonly disabled = signal(false);
}

describe('SwitchRow', () => {
  it('§11.3: shows an on/off setting as a switch and writes the change back', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const toggle = (fixture.nativeElement as HTMLElement).querySelector(
      '[role="switch"]',
    ) as HTMLInputElement;
    expect(toggle.checked).toBe(true);

    toggle.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.on()).toBe(false);
  });

  it('E73: a disabled switch does not change', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.disabled.set(true);
    await fixture.whenStable();
    const toggle = (fixture.nativeElement as HTMLElement).querySelector(
      '[role="switch"]',
    ) as HTMLInputElement;

    toggle.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.on()).toBe(true);
  });
});
