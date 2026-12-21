import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideI18n } from '@taube-bot/shared/i18n';
import { SetupForm, type SetupSubmission } from './setup-form';

@Component({
  imports: [SetupForm],
  template: `<ta-setup-form
    [defaultName]="defaultName"
    [failure]="failure"
    (submitted)="submissions.push($event)"
  />`,
})
class Host {
  readonly defaultName = 'My device';
  failure: string | null = null;
  readonly submissions: SetupSubmission[] = [];
}

describe('SetupForm', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideI18n()] }));

  it('§11.4: submits the setup token with the default passkey name', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const submit = element.querySelector<HTMLButtonElement>('[data-testid="setup-submit"]');
    const token = element.querySelector<HTMLInputElement>('[data-testid="setup-token"]');
    expect(submit?.disabled).toBe(true);

    if (token) {
      token.value = ' token-1 ';
      token.dispatchEvent(new Event('input'));
    }
    await fixture.whenStable();
    submit?.click();

    expect(fixture.componentInstance.submissions).toEqual([
      { setupToken: 'token-1', name: 'My device' },
    ]);
  });

  it('§11.4: shows the translated reason when the setup token was refused', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.failure = 'auth.setup-token-invalid';
    await fixture.whenStable();

    const alert = (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]');

    expect(alert?.textContent).toContain('Einrichtungs-Token');
  });

  it('§11.4: a token or name over the limit is refused, not cut', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const submit = element.querySelector<HTMLButtonElement>('[data-testid="setup-submit"]');
    const token = element.querySelector<HTMLInputElement>('[data-testid="setup-token"]');
    const name = element.querySelector<HTMLInputElement>('[data-testid="passkey-name"]');
    if (!token || !name) throw new Error('form fields missing');

    token.value = 't'.repeat(129);
    token.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    submit?.click();
    expect(submit?.disabled).toBe(true);

    token.value = 'token-1';
    token.dispatchEvent(new Event('input'));
    name.value = 'n'.repeat(65);
    name.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    submit?.click();

    expect(submit?.disabled).toBe(true);
    const hint = (id: string) =>
      element.querySelector<HTMLElement>(`[data-testid="${id}"]`)?.textContent;
    expect(hint('name-too-long')).toContain('auth.limits.nameTooLong');
    expect(hint('token-too-long')).toBeUndefined();
    expect(name.hasAttribute('maxlength')).toBe(false);
    expect(fixture.componentInstance.submissions).toEqual([]);
  });
});
