import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthApi, SessionStore } from '@taube-bot/auth/web-data-access';
import { ok } from '@taube-bot/shared/contracts';
import { provideI18n } from '@taube-bot/shared/i18n';
import { App } from './app';

async function render(signedIn: boolean) {
  TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideRouter([]),
      provideI18n(),
      { provide: AuthApi, useValue: { hasSession: () => Promise.resolve(ok(signedIn)) } },
    ],
  });
  await TestBed.inject(SessionStore).check();
  const fixture = TestBed.createComponent(App);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('App', () => {
  it('shows a top bar with the title and a link to the settings', async () => {
    const element = await render(true);

    expect(element.querySelector('h1')?.textContent).toContain('Taube Bot');
    expect(element.querySelector('h1 a img')?.getAttribute('src')).toBe('/icons/taube-bot-192.png');
    expect(element.querySelector('a[aria-label="Einstellungen"]')?.getAttribute('href')).toBe(
      '/settings',
    );
  });

  it('§11.4: a signed-out device sees the title but no link to the settings', async () => {
    const element = await render(false);

    expect(element.querySelector('h1')?.textContent).toContain('Taube Bot');
    expect(element.querySelector('h1 a img')?.getAttribute('src')).toBe('/icons/taube-bot-192.png');
    expect(element.querySelector('a[aria-label="Einstellungen"]')).toBeNull();
  });
});
