import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideI18n } from '@taube-bot/shared/i18n';
import { DeviceList } from './device-list';
import type { DeviceView } from './device-view';

const DEVICES: DeviceView[] = [
  {
    id: 'd1',
    browser: 'Chrome',
    system: 'Android',
    passkeyName: 'Pixel 7',
    lastActiveLabel: '5 min',
    current: true,
  },
  {
    id: 'd2',
    browser: 'Chrome',
    system: 'Linux',
    passkeyName: null,
    lastActiveLabel: '2 d',
    current: false,
  },
];

@Component({
  imports: [DeviceList],
  template: `<ta-device-list
    [devices]="devices"
    (signedOut)="signedOut.push($event)"
    (allSignedOut)="all = all + 1"
  />`,
})
class Host {
  readonly devices = DEVICES;
  readonly signedOut: string[] = [];
  all = 0;
}

describe('DeviceList', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideI18n()] }));

  it('§11.4: marks this device and signs out one device or all', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const query = (id: string) => [
      ...element.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`),
    ];

    query('sign-out')[1]?.click();
    query('sign-out-all')[0]?.click();

    expect(query('current-device')).toHaveLength(1);
    expect(query('device')[0]?.querySelector('[data-testid="current-device"]')).not.toBeNull();
    expect(fixture.componentInstance.signedOut).toEqual(['d2']);
    expect(fixture.componentInstance.all).toBe(1);
  });
});
