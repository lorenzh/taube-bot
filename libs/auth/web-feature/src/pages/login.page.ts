import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { SessionStore } from '@taube-bot/auth/web-data-access';
import { LoginCard } from '@taube-bot/auth/web-ui';
import { provideAuthTexts } from '../i18n/auth-texts';

/** The sign-in page (spec §11.4): a passkey and nothing else. */
@Component({
  selector: 'ta-login-page',
  imports: [LoginCard, TranslocoPipe],
  providers: [provideAuthTexts()],
  template: `
    <section class="space-y-4 py-6">
      <h2 class="px-4 text-xl font-semibold">{{ 'auth.login.heading' | transloco }}</h2>
      <ta-login-card [busy]="session.busy()" [failure]="session.failure()" (signIn)="signIn()" />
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
