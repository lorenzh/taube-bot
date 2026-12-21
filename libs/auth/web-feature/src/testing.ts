// Helpers of the specs in this library; not exported from the index.
import type { Provider } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { AuthApi, PasskeyCeremonies } from '@taube-bot/auth/web-data-access';
import { provideI18n } from '@taube-bot/shared/i18n';

/** What a spec fakes of the auth API and the passkey ceremonies. */
export interface AuthFakes {
  readonly api?: Partial<Record<keyof AuthApi, unknown>>;
  readonly ceremonies?: Partial<Record<keyof PasskeyCeremonies, unknown>>;
}

export function authProviders({ api = {}, ceremonies = {} }: AuthFakes = {}): Provider[] {
  return [
    provideI18n(),
    { provide: AuthApi, useValue: api },
    { provide: PasskeyCeremonies, useValue: ceremonies },
  ];
}

/** Text of an element found by its `data-testid`. */
export function byTestId(root: HTMLElement, id: string): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
}

/**
 * Waits until the texts of the `auth` scope are in the view. They come through a dynamic
 * import, which `whenStable` does not wait for, and a text that has not arrived renders as
 * an empty string; the heading is the first of them.
 */
export async function untilTextsLoaded(
  fixture: ComponentFixture<unknown>,
  heading: 'h2' | 'h3',
): Promise<void> {
  const element = fixture.nativeElement as HTMLElement;
  await vi.waitFor(async () => {
    await fixture.whenStable();
    expect(element.querySelector(heading)?.textContent?.trim()).not.toBe('');
    expect(element.querySelector(heading)).not.toBeNull();
  });
}
