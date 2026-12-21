import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideI18n } from '@taube-bot/shared/i18n';
import { PasskeyAdd } from './passkey-add';

@Component({
  imports: [PasskeyAdd],
  template: `<ta-passkey-add (added)="names.push($event)" />`,
})
class Host {
  readonly names: string[] = [];
}

describe('PasskeyAdd', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideI18n()] }));

  it('§11.4: a name over the limit shows a hint and adds nothing, a fitting one is added', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const input = element.querySelector<HTMLInputElement>('[data-testid="new-passkey-name"]');
    const button = element.querySelector<HTMLButtonElement>('[data-testid="add-passkey"]');
    const type = async (value: string) => {
      if (input) {
        input.value = value;
        input.dispatchEvent(new Event('input'));
      }
      await fixture.whenStable();
    };

    await type('n'.repeat(65));
    button?.click();
    expect(element.querySelector('[data-testid="name-too-long"]')?.textContent).toContain(
      'auth.limits.nameTooLong',
    );
    expect(button?.disabled).toBe(true);

    await type('Laptop');
    button?.click();

    expect(element.querySelector('[data-testid="name-too-long"]')).toBeNull();
    expect(fixture.componentInstance.names).toEqual(['Laptop']);
  });
});
