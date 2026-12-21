import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideSettings } from '@ng-icons/lucide';
import { SessionStore } from '@taube-bot/auth/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';

@Component({
  imports: [RouterOutlet, RouterLink, NgIcon, HlmButton, TranslocoPipe],
  providers: [provideIcons({ lucideSettings })],
  selector: 'ta-root',
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly session = inject(SessionStore);

  /** The settings are for signed-in devices; the login and setup pages have no menu. */
  protected readonly signedIn = computed(() => this.session.status() === 'signed-in');
}
