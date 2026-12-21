import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  InjectionToken,
  signal,
  type Signal,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { provideTranslocoScope, TranslocoPipe } from '@jsverse/transloco';
import {
  Backend,
  LoginStates,
  type LoginCommand,
  type BackendState,
} from '@taube-bot/logins/contracts';
import type { FormatSettings } from '@taube-bot/shared/contracts';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { SelectRow } from '@taube-bot/shared/ui';
import { formatDateTime } from '@taube-bot/shared/util';
import { firstValueFrom, timeout, timer } from 'rxjs';
import { LoginChallenge } from './login-challenge';
import { injectOnline } from './online';

export const LOGIN_FORMATS = new InjectionToken<Signal<FormatSettings>>('LOGIN_FORMATS');
const PATH = '/api/logins';
const TIMEOUT = 15000;
const POLL = 2000;
const names = { claude: 'Claude', codex: 'Codex', grok: 'Grok' } as const;
const format = (at: string | null, settings: FormatSettings) =>
  at ? formatDateTime(at, settings) : '—';

@Component({
  selector: 'ta-login-page',
  imports: [RouterLink, HlmButton, TranslocoPipe, SelectRow, LoginChallenge],
  providers: [
    provideTranslocoScope({
      scope: 'logins',
      loader: {
        de: () => import('./de').then((m) => m.de),
        en: () => import('./en').then((m) => m.en),
      },
    }),
  ],
  templateUrl: './login-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPage {
  private readonly formats = inject(LOGIN_FORMATS);
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly state = signal<BackendState[]>([]);
  private loading = false;
  private version = 0;
  protected readonly preferred = computed(
    () => this.state().find((row) => row.preferred)?.backend ?? 'claude',
  );
  protected readonly choices = Backend.options.map((value) => ({
    value,
    label: names[value],
    description: '',
  }));
  protected readonly rows = computed(() =>
    this.state().map((row) => ({
      ...row,
      name: names[row.backend],
      status: 'logins.state.' + row.state,
      feedback: 'logins.result.' + row.result,
      success: format(row.lastSuccess, this.formats()),
      failure: format(row.lastFailure, this.formats()),
      modesOptions: row.modes.map((value) => ({ value, label: value, description: '' })),
    })),
  );
  protected readonly serverArea = { area: 'server' };
  protected readonly online = injectOnline();
  protected readonly busy = signal(false);
  protected readonly locked = computed(() => this.busy() || !this.online());
  protected readonly error = signal(false);

  constructor() {
    void this.send();
    timer(POLL, POLL)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (!this.loading && this.state().some((row) => row.session)) void this.send();
      });
  }

  protected prefer(backend: Backend) {
    void this.send({ action: 'default', backend });
  }
  protected setMode(mode: string) {
    void this.send({ action: 'mode', backend: 'grok', mode });
  }
  protected start(backend: Backend) {
    void this.send({ action: 'start', backend });
  }

  /** A status poll started before a write must never restore a stale challenge. */
  protected async send(command?: LoginCommand) {
    if (this.locked()) return;
    const version = ++this.version;
    this.loading = true;
    this.busy.set(!!command);
    const request = command ? this.http.post(PATH, command) : this.http.get(PATH);
    try {
      const response = await firstValueFrom(
        request.pipe(timeout(TIMEOUT), takeUntilDestroyed(this.destroy)),
      );
      if (version !== this.version) return;
      this.state.set(LoginStates.parse(response));
      this.error.set(false);
    } catch {
      if (version === this.version) this.error.set(true);
    } finally {
      if (version === this.version) {
        this.busy.set(false);
        this.loading = false;
      }
    }
  }
}
