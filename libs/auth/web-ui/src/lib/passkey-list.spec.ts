import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideI18n } from '@taube-bot/shared/i18n';
import { PasskeyList, type PasskeyRename } from './passkey-list';
import type { PasskeyView } from './passkey-view';

const PHONE: PasskeyView = { id: 'pk1', name: 'Pixel 7', createdLabel: '01.03.2026' };
const LAPTOP: PasskeyView = { id: 'pk2', name: 'Laptop', createdLabel: '02.03.2026' };

@Component({
  imports: [PasskeyList],
  template: `<ta-passkey-list
    [passkeys]="passkeys()"
    [removable]="removable()"
    (renamed)="renames.push($event)"
    (removed)="removals.push($event)"
  />`,
})
class Host {
  readonly passkeys = signal([PHONE, LAPTOP]);
  readonly removable = signal(true);
  readonly renames: PasskeyRename[] = [];
  readonly removals: string[] = [];
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const rows = () => [...element.querySelectorAll<HTMLElement>('[data-testid="passkey"]')];
  const within = <T extends HTMLElement>(row: number, id: string) =>
    rows()[row]?.querySelector<T>(`[data-testid="${id}"]`) ?? null;
  return { fixture, element, rows, within };
}

describe('PasskeyList', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideI18n()] }));

  it('§11.4: keeps keyboard focus in the edited row and defaults removal to cancel', async () => {
    const { fixture, within } = await render();
    for (const action of ['rename', 'remove']) {
      within(1, action)?.click();
      await fixture.whenStable();
      expect(document.activeElement).toBe(
        within(1, action === 'rename' ? 'rename-input' : 'cancel'),
      );
      within(1, 'cancel')?.click();
      await fixture.whenStable();
      expect(document.activeElement).toBe(within(1, action));
    }
  });

  it('§11.4: renames a passkey inline and sends the trimmed name', async () => {
    const { fixture, within } = await render();

    within(1, 'rename')?.click();
    await fixture.whenStable();
    const input = within<HTMLInputElement>(1, 'rename-input');
    expect(input?.value).toBe('Laptop');
    if (input) {
      input.value = '  Work laptop ';
      input.dispatchEvent(new Event('input'));
    }
    await fixture.whenStable();
    within(1, 'save-name')?.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.renames).toEqual([{ id: 'pk2', name: 'Work laptop' }]);
    expect(within(1, 'passkey-name')?.textContent).toContain('Laptop');
  });

  it('§11.4: a new name over the limit shows a hint and cannot be saved', async () => {
    const { fixture, within } = await render();

    within(1, 'rename')?.click();
    await fixture.whenStable();
    const input = within<HTMLInputElement>(1, 'rename-input');
    if (input) {
      input.value = 'n'.repeat(65);
      input.dispatchEvent(new Event('input'));
    }
    await fixture.whenStable();
    within<HTMLButtonElement>(1, 'save-name')?.click();

    expect(within(1, 'name-too-long')?.textContent).toContain('auth.limits.nameTooLong');
    expect(within<HTMLButtonElement>(1, 'save-name')?.disabled).toBe(true);
    expect(fixture.componentInstance.renames).toEqual([]);
  });

  it('§11.4: removing a passkey asks first and removes only after the confirmation', async () => {
    const { fixture, within } = await render();

    within(0, 'remove')?.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.removals).toEqual([]);
    within(0, 'confirm-remove')?.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.removals).toEqual(['pk1']);
  });

  it('§11.4: the last passkey has no remove button', async () => {
    const { fixture, within } = await render();

    fixture.componentInstance.passkeys.set([PHONE]);
    fixture.componentInstance.removable.set(false);
    await fixture.whenStable();

    expect(within(0, 'remove')).toBeNull();
    expect(within(0, 'rename')).not.toBeNull();
  });
});
