import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { SessionStore } from '@taube-bot/auth/web-data-access';
import { LoginCard } from '@taube-bot/auth/web-ui';
import { provideAuthTexts } from '../i18n/auth-texts';
import { loginDestination } from '../routing/auth-guards';

/** The sign-in page (spec §11.4): a passkey, and a link to the setup for a recovery token. */
@Component({
  selector: 'ta-login-page',
  imports: [LoginCard, RouterLink, TranslocoPipe],
  providers: [provideAuthTexts()],
  template: `
    <section
      class="bg-card text-card-foreground mx-4 my-8 flex max-w-md flex-col gap-4 rounded-xl border py-5 shadow-sm sm:mx-auto sm:my-16 sm:px-2 sm:py-7"
    >
      <h2 class="px-4 text-xl font-semibold">{{ 'auth.login.heading' | transloco }}</h2>
      <ta-login-card [busy]="session.busy()" [failure]="session.failure()" (signIn)="signIn()" />
      <p class="px-4 text-center">
        <a
          routerLink="/setup"
          class="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex min-h-11 items-center rounded-md text-sm underline underline-offset-4 outline-none focus-visible:ring-3"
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
  private readonly destination = loginDestination(this.router);

  protected async signIn(): Promise<void> {
    await this.session.signIn();
    if (this.session.status() === 'signed-in') await this.router.navigateByUrl(this.destination);
  }
}
