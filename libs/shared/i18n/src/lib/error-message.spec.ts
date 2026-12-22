import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { ErrorMessagePipe } from './error-message';
import { provideI18n } from './provide-i18n';

@Component({
  imports: [ErrorMessagePipe],
  template: `<p>{{ code() | errorMessage }}</p>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly code = signal('db.migration-failed');
}

async function render(code: string) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.code.set(code);
  await fixture.whenStable();
  const text = () => (fixture.nativeElement as HTMLElement).textContent?.trim();
  return { fixture, text };
}

describe('errorMessage', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideI18n()] }));

  it('loads the English session error for an English device', async () => {
    const service = TestBed.inject(TranslocoService);
    service.setActiveLang('en');
    await firstValueFrom(service.load('en'));
    const { text } = await render('chat.session-unavailable');
    expect(text()).toBe('This session cannot be resumed.');
  });

  it('§10.4: translates an error code the server sends', async () => {
    const { text } = await render('shared.invalid-input');

    expect(text()).toBe('Die Eingabe ist ungültig.');
  });

  it('§10.4: an error code without a translation shows the raw code', async () => {
    const { text } = await render('chat.not-yet-known');

    expect(text()).toBe('Unbekannter Fehler (chat.not-yet-known)');
  });

  it('§10.4: the message follows a switch of the language', async () => {
    const { fixture, text } = await render('db.migration-failed');
    const transloco = TestBed.inject(TranslocoService);

    await firstValueFrom(transloco.load('en'));
    transloco.setActiveLang('en');
    await fixture.whenStable();

    expect(text()).toBe('The database could not be updated.');
  });
});
