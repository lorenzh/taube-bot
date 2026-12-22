import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { isActive, Router, RouterLink, RouterOutlet } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideSearch, lucideSettings } from '@ng-icons/lucide';
import { SessionStore } from '@taube-bot/auth/web-data-access';

@Component({
  imports: [RouterOutlet, RouterLink, NgIcon, TranslocoPipe],
  providers: [provideIcons({ lucideSearch, lucideSettings })],
  selector: 'ta-root',
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly ownHeader = signal(false);
  private readonly router = inject(Router);
  protected readonly links = [
    { path: '/search', label: 'app.search', icon: 'lucideSearch' },
    { path: '/settings', label: 'app.settings', icon: 'lucideSettings' },
  ].map((link) => ({
    ...link,
    active: isActive(link.path, this.router, { queryParams: 'ignored' }),
  }));
  private readonly session = inject(SessionStore);

  /** The settings are for signed-in devices; the login and setup pages have no menu. */
  protected readonly signedIn = computed(() => this.session.status() === 'signed-in');
}
