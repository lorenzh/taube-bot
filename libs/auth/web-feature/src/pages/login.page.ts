import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { SessionStore } from '@taube-bot/auth/web-data-access';
import { LoginCard } from '@taube-bot/auth/web-ui';
import { provideAuthTexts } from '../i18n/auth-texts';

/** The sign-in page (spec §11.4): a passkey, and a link to the setup for a recovery token. */
@Component({
  selector: 'ta-login-page',
  imports: [LoginCard, RouterLink, TranslocoPipe],
  providers: [provideAuthTexts()],
  template: `
    <section class="space-y-4 py-6">
      <h2 class="px-4 text-xl font-semibold">{{ 'auth.login.heading' | transloco }}</h2>
      <ta-login-card [busy]="session.busy()" [failure]="session.failure()" (signIn)="signIn()" />
      <p class="px-4">
        <a
          routerLink="/setup"
          class="text-muted-foreground inline-flex h-11 items-center text-sm underline"
          data-testid="setup-link"
        >
          {{ 'auth.login.setupLink' | transloco }}
        </a>
      </p>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class LoginPage {
  protected readonly session = inject(SessionStore);
  private readonly router = inject(Router);

  protected async signIn(): Promise<void> {
    await this.session.signIn();
    if (this.session.status() === 'signed-in') await this.router.navigateByUrl('/');
  }
}
