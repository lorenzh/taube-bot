import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoPipe, translateSignal } from '@jsverse/transloco';
import { SessionStore } from '@taube-bot/auth/web-data-access';
import { SetupForm, type SetupSubmission } from '@taube-bot/auth/web-ui';
import { provideAuthTexts } from '../i18n/auth-texts';

/** Where the first owner lands: the settings, which recommend a second passkey (spec §11.4). */
const AFTER_SETUP = '/settings';

/** The setup of the first owner (spec §11.4): setup token from the server log, first passkey. */
@Component({
  selector: 'ta-setup-page',
  imports: [SetupForm, TranslocoPipe],
  providers: [provideAuthTexts()],
  template: `
    <section
      class="bg-card text-card-foreground mx-4 my-8 flex max-w-md flex-col gap-4 rounded-xl border py-5 shadow-sm sm:mx-auto sm:my-16 sm:px-2 sm:py-7"
    >
      <h2 class="px-4 text-xl font-semibold">{{ 'auth.setup.heading' | transloco }}</h2>
      <ta-setup-form
        [busy]="session.busy()"
        [failure]="session.failure()"
        [defaultName]="defaultName()"
        (submitted)="setUp($event)"
      />
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SetupPage {
  protected readonly session = inject(SessionStore);
  private readonly router = inject(Router);

  protected readonly defaultName = translateSignal('setup.defaultName'); // relative to the scope `auth`, unlike the pipe

  protected async setUp(submission: SetupSubmission): Promise<void> {
    await this.session.registerOwner(submission);
    if (this.session.status() === 'signed-in') await this.router.navigateByUrl(AFTER_SETUP);
  }
}
