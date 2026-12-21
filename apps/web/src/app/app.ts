import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideSearch, lucideSettings } from '@ng-icons/lucide';
import { SessionStore } from '@taube-bot/auth/web-data-access';

@Component({
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NgIcon, TranslocoPipe],
  providers: [provideIcons({ lucideSearch, lucideSettings })],
  selector: 'ta-root',
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly links = [
    { path: '/search', label: 'app.search', icon: 'lucideSearch' },
    { path: '/settings', label: 'app.settings', icon: 'lucideSettings' },
  ] as const;
  protected readonly currentPage = 'page';
  private readonly session = inject(SessionStore);

  /** The settings are for signed-in devices; the login and setup pages have no menu. */
  protected readonly signedIn = computed(() => this.session.status() === 'signed-in');
}
