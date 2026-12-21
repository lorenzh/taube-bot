import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';

interface InstallOffer extends Event {
  prompt(): Promise<unknown>;
}

/** Listen at bootstrap because Chromium can offer installation before settings opens. */
@Injectable({ providedIn: 'root' })
export class AppInstallStore {
  private readonly state = signal<InstallOffer | 'failed' | 'idle' | 'prompting'>('idle');
  readonly available = computed(() => typeof this.state() === 'object');
  readonly failed = computed(() => this.state() === 'failed');

  constructor() {
    const offer = (event: Event) => {
      event.preventDefault();
      this.state.set(event as InstallOffer);
    };
    const installed = () => this.state.set('idle');
    window.addEventListener('beforeinstallprompt', offer);
    window.addEventListener('appinstalled', installed);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('beforeinstallprompt', offer);
      window.removeEventListener('appinstalled', installed);
    });
  }

  async install(): Promise<void> {
    const offer = this.state();
    if (typeof offer === 'string') return;

    // Each offer is single-use, even when dismissed. Respect newer events while the dialog is open.
    this.state.set('prompting');
    try {
      await offer.prompt();
      if (this.state() === 'prompting') this.state.set('idle');
    } catch {
      if (this.state() === 'prompting') this.state.set('failed');
    }
  }
}
