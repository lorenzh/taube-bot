import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthApi, SessionStore } from '@taube-bot/auth/web-data-access';
import { ok } from '@taube-bot/shared/contracts';
import { provideI18n } from '@taube-bot/shared/i18n';
import { App } from './app';

@Component({ template: '' })
class Page {}

async function render(signedIn: boolean) {
  TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideRouter([
        { path: '', component: Page },
        { path: 'settings', component: Page },
        { path: 'detail', component: Page, data: { ownHeader: true } },
      ]),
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

  it('leaves navigation to pages with their own header and restores it on return', async () => {
    const element = await render(true);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/detail?subagents=1');
    TestBed.tick();
    expect(element.querySelector('header')).toBeNull();
    await router.navigateByUrl('/');
    TestBed.tick();
    expect(element.querySelector('header a[href="/settings"]')).toBeTruthy();
  });

  it('marks only the active global destination even with a settings section selected', async () => {
    const element = await render(true);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/settings?area=server');
    TestBed.tick();
    const current = 'header a[aria-current="page"]';
    expect(element.querySelectorAll(current)).toHaveLength(1);
    expect(element.querySelector(current)?.getAttribute('href')).toBe('/settings');
    await router.navigateByUrl('/');
    TestBed.tick();
    expect(element.querySelector(current)).toBeNull();
  });

  it('§11.4: a signed-out device sees the title but no link to the settings', async () => {
    const element = await render(false);

    expect(element.querySelector('h1')?.textContent).toContain('Taube Bot');
    expect(element.querySelector('h1 a img')?.getAttribute('src')).toBe('/icons/taube-bot-192.png');
    expect(element.querySelector('a[aria-label="Einstellungen"]')).toBeNull();
  });
});
